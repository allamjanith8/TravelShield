/**
 * TravelShield — Baseline / Load Test Runner
 * ============================================
 * Simulates 100 virtual users for 60 seconds against the live API.
 * Measures: RPS, avg/min/max/p95/p99 response times, error rates.
 * Outputs: load-report.json  +  load-report.xlsx
 *
 * Usage:  node automated_test/load-test-runner.js
 */

'use strict';

const http   = require('http');
const https  = require('https');
const path   = require('path');
const fs     = require('fs');

// ── Config ────────────────────────────────────────────────────────────────────
const INPUT    = JSON.parse(fs.readFileSync(path.join(__dirname, 'input.json'), 'utf8'));
const BASE_URL = INPUT.baseUrl;                    // http://localhost:5000
const VUS      = 100;                              // virtual users
const DURATION = 60_000;                           // 60 seconds in ms
const CREDS    = INPUT.credentials;

// ── Low-level HTTP request ────────────────────────────────────────────────────
function httpReq(method, urlPath, body, headers = {}, timeout = 8000) {
  return new Promise(resolve => {
    const start = Date.now();
    const url   = new URL(urlPath, BASE_URL);
    const lib   = url.protocol === 'https:' ? https : http;
    const bodyStr = body ? JSON.stringify(body) : null;

    const options = {
      hostname : url.hostname,
      port     : url.port || (url.protocol === 'https:' ? 443 : 80),
      path     : url.pathname + url.search,
      method,
      headers  : {
        'Content-Type': 'application/json',
        ...(bodyStr && { 'Content-Length': Buffer.byteLength(bodyStr) }),
        ...headers,
      },
      timeout,
    };

    const req = lib.request(options, res => {
      let data = '';
      res.on('data', d => (data += d));
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch {}
        resolve({ status: res.statusCode, body: parsed, ms: Date.now() - start, error: null });
      });
    });
    req.on('error', e  => resolve({ status: 0, body: null, ms: Date.now() - start, error: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: null, ms: timeout, error: 'TIMEOUT' }); });
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function bearer(token) { return token ? { Authorization: `Bearer ${token}` } : {}; }

// ── Acquire Tokens ────────────────────────────────────────────────────────────
async function acquireTokens() {
  const [ur, ar] = await Promise.all([
    httpReq('POST', '/api/auth/login', CREDS.user),
    httpReq('POST', '/api/auth/login', CREDS.admin),
  ]);
  return {
    user  : ur.body?.data?.accessToken  || null,
    admin : ar.body?.data?.accessToken  || null,
    userId: ur.body?.data?.user?.id     || 'unknown-user-id',
    adminId: ar.body?.data?.user?.id    || 'unknown-admin-id',
  };
}

// ── Define 305 Test Scenarios ─────────────────────────────────────────────────
// Each scenario becomes one "test case" row in the Excel.
// The load test runs ALL scenarios in rotation across the 100 VUs.

function buildScenarios(tokens) {
  const U = bearer(tokens.user);
  const A = bearer(tokens.admin);

  const scenarios = [];

  // ── Helper to push multiple param variants ────────────────────────────────
  const push = (id, name, method, path, body, headers, expectedStatus, category, subCategory) =>
    scenarios.push({ id, name, method, path, body, headers, expectedStatus, category, subCategory });

  // ── 1. AUTH ENDPOINTS (30 scenarios) ─────────────────────────────────────
  push('TC001','Login - valid user credentials','POST','/api/auth/login',CREDS.user,{},[200],'Auth','Login');
  push('TC002','Login - valid admin credentials','POST','/api/auth/login',CREDS.admin,{},[200],'Auth','Login');
  push('TC003','Login - wrong password','POST','/api/auth/login',{email:CREDS.user.email,password:'Wrong@999'},{},[401],'Auth','Login');
  push('TC004','Login - invalid email format','POST','/api/auth/login',{email:'notanemail',password:'pass'},{},[400,422],'Auth','Login');
  push('TC005','Login - empty body','POST','/api/auth/login',{},{},[400,422],'Auth','Login');
  push('TC006','Register - new random user','POST','/api/auth/register',{email:`loadtest_${Date.now()}@test.com`,password:'Load@12345',firstName:'Load',lastName:'User'},{},[201],'Auth','Register');
  push('TC007','Register - missing firstName','POST','/api/auth/register',{email:`lt2_${Date.now()}@test.com`,password:'Load@12345',lastName:'User'},{},[400,422],'Auth','Register');
  push('TC008','Register - short password','POST','/api/auth/register',{email:`lt3_${Date.now()}@test.com`,password:'short',firstName:'L',lastName:'T'},{},[400,422],'Auth','Register');
  push('TC009','Get /me - authenticated user','GET','/api/auth/me',null,U,[200],'Auth','Profile');
  push('TC010','Get /me - authenticated admin','GET','/api/auth/me',null,A,[200],'Auth','Profile');
  push('TC011','Get /me - no token','GET','/api/auth/me',null,{},[401],'Auth','Profile');
  push('TC012','Forgot password - valid email','POST','/api/auth/forgot-password',{email:CREDS.user.email},{},[200],'Auth','Password');
  push('TC013','Forgot password - unknown email','POST','/api/auth/forgot-password',{email:'nobody@unknown.com'},{},[200,404],'Auth','Password');
  push('TC014','Forgot password - invalid email','POST','/api/auth/forgot-password',{email:'bad-email'},{},[400,422],'Auth','Password');
  push('TC015','Logout - no token','POST','/api/auth/logout',{},{},[200],'Auth','Logout');
  push('TC016','Refresh - empty token','POST','/api/auth/refresh',{refreshToken:''},{},[400,422],'Auth','Token');
  push('TC017','Refresh - invalid token','POST','/api/auth/refresh',{refreshToken:'not.a.refresh.token'},{},[401,400],'Auth','Token');
  push('TC018','Verify email - invalid token','POST','/api/auth/verify-email',{token:'badtoken'},{},[400,401,404],'Auth','Email');
  push('TC019','Force reset - no auth (DESIGN FLAW)','POST','/api/auth/force-reset-password',{email:'probe@test.com',password:'Hacked@1'},{},[401,403,404],'Auth','Password');
  push('TC020','Login - SQL injection in email','POST','/api/auth/login',{"email":"' OR 1=1 --","password":"x"},{},[400,401,422],'Auth','Injection');
  push('TC021','Login - SQL injection in password','POST','/api/auth/login',{email:'test@test.com',password:"' OR '1'='1"},{},[401],'Auth','Injection');
  push('TC022','Login - XSS in email field','POST','/api/auth/login',{email:'<script>alert(1)</script>@x.com',password:'x'},{},[400,401,422],'Auth','XSS');
  push('TC023','Login - empty string fields','POST','/api/auth/login',{email:'',password:''},{},[400,422],'Auth','Validation');
  push('TC024','Register - duplicate email (user)','POST','/api/auth/register',{email:CREDS.user.email,password:'Load@12345',firstName:'D',lastName:'U'},{},[400,409,422],'Auth','Register');
  push('TC025','Register - duplicate email (admin)','POST','/api/auth/register',{email:CREDS.admin.email,password:'Load@12345',firstName:'D',lastName:'A'},{},[400,409,422],'Auth','Register');
  push('TC026','Login - concurrent user login #1','POST','/api/auth/login',CREDS.user,{},[200],'Auth','Concurrency');
  push('TC027','Login - concurrent user login #2','POST','/api/auth/login',CREDS.user,{},[200],'Auth','Concurrency');
  push('TC028','Login - concurrent admin login #1','POST','/api/auth/login',CREDS.admin,{},[200],'Auth','Concurrency');
  push('TC029','Login - concurrent admin login #2','POST','/api/auth/login',CREDS.admin,{},[200],'Auth','Concurrency');
  push('TC030','Login - null fields','POST','/api/auth/login',{email:null,password:null},{},[400,422],'Auth','Validation');

  // ── 2. DASHBOARD (10 scenarios) ──────────────────────────────────────────
  push('TC031','Dashboard - user authenticated','GET','/api/dashboard',null,U,[200],'Dashboard','Read');
  push('TC032','Dashboard - admin authenticated','GET','/api/dashboard',null,A,[200],'Dashboard','Read');
  push('TC033','Dashboard - no token','GET','/api/dashboard',null,{},[401],'Dashboard','Auth');
  push('TC034','Dashboard - bad token','GET','/api/dashboard',null,{Authorization:'Bearer bad'},[401],'Dashboard','Auth');
  push('TC035','Dashboard - concurrent req #1','GET','/api/dashboard',null,U,[200],'Dashboard','Concurrency');
  push('TC036','Dashboard - concurrent req #2','GET','/api/dashboard',null,U,[200],'Dashboard','Concurrency');
  push('TC037','Dashboard - concurrent req #3','GET','/api/dashboard',null,A,[200],'Dashboard','Concurrency');
  push('TC038','Dashboard - repeated rapid req','GET','/api/dashboard',null,U,[200],'Dashboard','Load');
  push('TC039','Dashboard - admin repeated rapid req','GET','/api/dashboard',null,A,[200],'Dashboard','Load');
  push('TC040','Dashboard - expired token','GET','/api/dashboard',null,{Authorization:'Bearer eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjF9.sig'},[401],'Dashboard','Auth');

  // ── 3. SAFETY SCORE (10 scenarios) ───────────────────────────────────────
  push('TC041','Safety score - default','GET','/api/safety-score',null,U,[200],'Safety','Read');
  push('TC042','Safety score - admin user','GET','/api/safety-score',null,A,[200],'Safety','Read');
  push('TC043','Safety score - with lat/lng params','GET','/api/safety-score?lat=1.28&lng=103.86',null,U,[200],'Safety','Read');
  push('TC044','Safety score - no token','GET','/api/safety-score',null,{},[401],'Safety','Auth');
  push('TC045','Safety score - concurrent #1','GET','/api/safety-score',null,U,[200],'Safety','Concurrency');
  push('TC046','Safety score - concurrent #2','GET','/api/safety-score',null,U,[200],'Safety','Concurrency');
  push('TC047','Safety score - concurrent #3','GET','/api/safety-score',null,A,[200],'Safety','Concurrency');
  push('TC048','Safety score - repeated load #1','GET','/api/safety-score',null,U,[200],'Safety','Load');
  push('TC049','Safety score - repeated load #2','GET','/api/safety-score',null,U,[200],'Safety','Load');
  push('TC050','Safety score - repeated load #3','GET','/api/safety-score',null,A,[200],'Safety','Load');

  // ── 4. MAP / NEARBY (15 scenarios) ───────────────────────────────────────
  push('TC051','Map nearby - Marina Bay','GET','/api/map/nearby?lat=1.2834&lng=103.8607',null,U,[200],'Map','Nearby');
  push('TC052','Map nearby - Orchard Road','GET','/api/map/nearby?lat=1.3048&lng=103.8318',null,U,[200],'Map','Nearby');
  push('TC053','Map nearby - Sentosa','GET','/api/map/nearby?lat=1.2494&lng=103.8303',null,U,[200],'Map','Nearby');
  push('TC054','Map nearby - admin user','GET','/api/map/nearby?lat=1.28&lng=103.86',null,A,[200],'Map','Nearby');
  push('TC055','Map nearby - no token','GET','/api/map/nearby?lat=1.28&lng=103.86',null,{},[401],'Map','Auth');
  push('TC056','Map nearby - missing params','GET','/api/map/nearby',null,U,[200,400],'Map','Validation');
  push('TC057','Map nearby - invalid lat','GET','/api/map/nearby?lat=abc&lng=103.86',null,U,[200,400],'Map','Validation');
  push('TC058','Safe route - valid destination','POST','/api/map/safe-route',{destinationLat:1.295,destinationLng:103.855},U,[200],'Map','Route');
  push('TC059','Safe route - second destination','POST','/api/map/safe-route',{destinationLat:1.3048,destinationLng:103.8318},U,[200],'Map','Route');
  push('TC060','Safe route - admin user','POST','/api/map/safe-route',{destinationLat:1.28,destinationLng:103.86},A,[200],'Map','Route');
  push('TC061','Safe route - no token','POST','/api/map/safe-route',{destinationLat:1.28,destinationLng:103.86},{},[401],'Map','Auth');
  push('TC062','Safe route - missing params','POST','/api/map/safe-route',{},U,[400,422],'Map','Validation');
  push('TC063','Map nearby - concurrent #1','GET','/api/map/nearby?lat=1.28&lng=103.86',null,U,[200],'Map','Concurrency');
  push('TC064','Map nearby - concurrent #2','GET','/api/map/nearby?lat=1.28&lng=103.86',null,U,[200],'Map','Concurrency');
  push('TC065','Map nearby - repeated load','GET','/api/map/nearby?lat=1.28&lng=103.86',null,U,[200],'Map','Load');

  // ── 5. PLACES (15 scenarios) ──────────────────────────────────────────────
  push('TC066','Places - all places','GET','/api/places',null,U,[200],'Places','Read');
  push('TC067','Places - page 1','GET','/api/places?page=1&limit=10',null,U,[200],'Places','Pagination');
  push('TC068','Places - page 2','GET','/api/places?page=2&limit=10',null,U,[200],'Places','Pagination');
  push('TC069','Places - filter by category','GET','/api/places?category=HOTEL',null,U,[200],'Places','Filter');
  push('TC070','Places - search by name','GET','/api/places?search=Marina',null,U,[200],'Places','Search');
  push('TC071','Places - search by name 2','GET','/api/places?search=Hotel',null,U,[200],'Places','Search');
  push('TC072','Places - admin user','GET','/api/places',null,A,[200],'Places','Read');
  push('TC073','Places - no token','GET','/api/places',null,{},[401],'Places','Auth');
  push('TC074','Places - large limit','GET','/api/places?limit=100',null,U,[200],'Places','Pagination');
  push('TC075','Places - concurrent #1','GET','/api/places',null,U,[200],'Places','Concurrency');
  push('TC076','Places - concurrent #2','GET','/api/places',null,U,[200],'Places','Concurrency');
  push('TC077','Places - concurrent #3','GET','/api/places',null,A,[200],'Places','Concurrency');
  push('TC078','Places - load test #1','GET','/api/places?page=1',null,U,[200],'Places','Load');
  push('TC079','Places - load test #2','GET','/api/places?page=1',null,U,[200],'Places','Load');
  push('TC080','Places - category RESTAURANT','GET','/api/places?category=RESTAURANT',null,U,[200],'Places','Filter');

  // ── 6. ALERTS (20 scenarios) ──────────────────────────────────────────────
  push('TC081','Alerts - all alerts user','GET','/api/alerts',null,U,[200],'Alerts','Read');
  push('TC082','Alerts - all alerts admin','GET','/api/alerts',null,A,[200],'Alerts','Read');
  push('TC083','Alerts - unread only','GET','/api/alerts?unreadOnly=true',null,U,[200],'Alerts','Filter');
  push('TC084','Alerts - filter by type','GET','/api/alerts?type=SAFETY',null,U,[200],'Alerts','Filter');
  push('TC085','Alerts - filter by severity','GET','/api/alerts?severity=HIGH',null,U,[200],'Alerts','Filter');
  push('TC086','Alerts - page 1','GET','/api/alerts?page=1&limit=5',null,U,[200],'Alerts','Pagination');
  push('TC087','Alerts - page 2','GET','/api/alerts?page=2&limit=5',null,U,[200],'Alerts','Pagination');
  push('TC088','Alerts - no token','GET','/api/alerts',null,{},[401],'Alerts','Auth');
  push('TC089','Alerts - mark all read','PATCH','/api/alerts/read-all',null,U,[200],'Alerts','Write');
  push('TC090','Alerts - mark all read admin','PATCH','/api/alerts/read-all',null,A,[200],'Alerts','Write');
  push('TC091','Alerts - mark all read no token','PATCH','/api/alerts/read-all',null,{},[401],'Alerts','Auth');
  push('TC092','Alerts - mark single fake id read','PATCH','/api/alerts/00000000-0000-0000-0000-000000000001/read',null,U,[200,404],'Alerts','Write');
  push('TC093','Alerts - concurrent read #1','GET','/api/alerts',null,U,[200],'Alerts','Concurrency');
  push('TC094','Alerts - concurrent read #2','GET','/api/alerts',null,U,[200],'Alerts','Concurrency');
  push('TC095','Alerts - concurrent read #3','GET','/api/alerts',null,A,[200],'Alerts','Concurrency');
  push('TC096','Alerts - load test #1','GET','/api/alerts',null,U,[200],'Alerts','Load');
  push('TC097','Alerts - load test #2','GET','/api/alerts',null,U,[200],'Alerts','Load');
  push('TC098','Alerts - load test #3','GET','/api/alerts',null,A,[200],'Alerts','Load');
  push('TC099','Alerts - severity LOW filter','GET','/api/alerts?severity=LOW',null,U,[200],'Alerts','Filter');
  push('TC100','Alerts - severity CRITICAL filter','GET','/api/alerts?severity=CRITICAL',null,U,[200],'Alerts','Filter');

  // ── 7. EMERGENCY (20 scenarios) ───────────────────────────────────────────
  push('TC101','Emergency contacts - get list user','GET','/api/emergency/contacts',null,U,[200],'Emergency','Contacts');
  push('TC102','Emergency contacts - get list admin','GET','/api/emergency/contacts',null,A,[200],'Emergency','Contacts');
  push('TC103','Emergency contacts - no token','GET','/api/emergency/contacts',null,{},[401],'Emergency','Auth');
  push('TC104','Emergency contacts - create user','POST','/api/emergency/contacts',{name:'Test Contact',relationship:'Friend',phone:'+6591234567'},U,[201],'Emergency','Contacts');
  push('TC105','Emergency contacts - create admin','POST','/api/emergency/contacts',{name:'Admin Contact',relationship:'Colleague',phone:'+6598765432'},A,[201],'Emergency','Contacts');
  push('TC106','Emergency contacts - create missing name','POST','/api/emergency/contacts',{relationship:'Friend',phone:'+6591234567'},U,[400,422],'Emergency','Validation');
  push('TC107','Emergency contacts - create no token','POST','/api/emergency/contacts',{name:'T',relationship:'F',phone:'+65'},{},[401],'Emergency','Auth');
  push('TC108','Emergency contacts - delete fake id','DELETE','/api/emergency/contacts/00000000-0000-0000-0000-000000000001',null,U,[200],'Emergency','Contacts');
  push('TC109','Emergency SOS - trigger user','POST','/api/emergency/sos',{latitude:1.28,longitude:103.86,location:'Marina Bay'},U,[201],'Emergency','SOS');
  push('TC110','Emergency SOS - trigger admin','POST','/api/emergency/sos',{latitude:1.30,longitude:103.83,location:'Orchard'},A,[201],'Emergency','SOS');
  push('TC111','Emergency SOS - no location','POST','/api/emergency/sos',{latitude:1.28,longitude:103.86},U,[201],'Emergency','SOS');
  push('TC112','Emergency SOS - no token','POST','/api/emergency/sos',{latitude:1.28,longitude:103.86},{},[401],'Emergency','Auth');
  push('TC113','Emergency SOS - no coordinates','POST','/api/emergency/sos',{location:'Unknown'},U,[201],'Emergency','SOS');
  push('TC114','Emergency contacts - concurrent get #1','GET','/api/emergency/contacts',null,U,[200],'Emergency','Concurrency');
  push('TC115','Emergency contacts - concurrent get #2','GET','/api/emergency/contacts',null,U,[200],'Emergency','Concurrency');
  push('TC116','Emergency contacts - load test #1','GET','/api/emergency/contacts',null,U,[200],'Emergency','Load');
  push('TC117','Emergency contacts - load test #2','GET','/api/emergency/contacts',null,A,[200],'Emergency','Load');
  push('TC118','Emergency SOS - load test #1','POST','/api/emergency/sos',{latitude:1.28,longitude:103.86},U,[201],'Emergency','Load');
  push('TC119','Emergency SOS - load test #2','POST','/api/emergency/sos',{latitude:1.29,longitude:103.87},U,[201],'Emergency','Load');
  push('TC120','Emergency SOS - different type','POST','/api/emergency/sos',{latitude:1.28,longitude:103.86,type:'MEDICAL'},U,[201],'Emergency','SOS');

  // ── 8. TRAVEL HISTORY (10 scenarios) ─────────────────────────────────────
  push('TC121','Travel history - today','GET','/api/travel-history?period=today',null,U,[200],'TravelHistory','Read');
  push('TC122','Travel history - week','GET','/api/travel-history?period=week',null,U,[200],'TravelHistory','Read');
  push('TC123','Travel history - month','GET','/api/travel-history?period=month',null,U,[200],'TravelHistory','Read');
  push('TC124','Travel history - yesterday','GET','/api/travel-history?period=yesterday',null,U,[200],'TravelHistory','Read');
  push('TC125','Travel history - admin','GET','/api/travel-history',null,A,[200],'TravelHistory','Read');
  push('TC126','Travel history - no token','GET','/api/travel-history',null,{},[401],'TravelHistory','Auth');
  push('TC127','Travel history - pagination p1','GET','/api/travel-history?page=1&limit=5',null,U,[200],'TravelHistory','Pagination');
  push('TC128','Travel history - concurrent #1','GET','/api/travel-history',null,U,[200],'TravelHistory','Concurrency');
  push('TC129','Travel history - load test #1','GET','/api/travel-history',null,U,[200],'TravelHistory','Load');
  push('TC130','Travel history - load test #2','GET','/api/travel-history',null,A,[200],'TravelHistory','Load');

  // ── 9. DIGITAL ID (10 scenarios) ─────────────────────────────────────────
  push('TC131','Digital ID - user','GET','/api/profile/digital-id',null,U,[200],'DigitalID','Read');
  push('TC132','Digital ID - admin','GET','/api/profile/digital-id',null,A,[200],'DigitalID','Read');
  push('TC133','Digital ID - no token','GET','/api/profile/digital-id',null,{},[401],'DigitalID','Auth');
  push('TC134','Digital ID - concurrent #1','GET','/api/profile/digital-id',null,U,[200],'DigitalID','Concurrency');
  push('TC135','Digital ID - concurrent #2','GET','/api/profile/digital-id',null,U,[200],'DigitalID','Concurrency');
  push('TC136','Digital ID - concurrent #3','GET','/api/profile/digital-id',null,A,[200],'DigitalID','Concurrency');
  push('TC137','Digital ID - load test #1','GET','/api/profile/digital-id',null,U,[200],'DigitalID','Load');
  push('TC138','Digital ID - load test #2','GET','/api/profile/digital-id',null,U,[200],'DigitalID','Load');
  push('TC139','Digital ID - load test #3','GET','/api/profile/digital-id',null,A,[200],'DigitalID','Load');
  push('TC140','Digital ID - load test #4','GET','/api/profile/digital-id',null,U,[200],'DigitalID','Load');

  // ── 10. CHAT (15 scenarios) ───────────────────────────────────────────────
  push('TC141','Chat messages - get user','GET','/api/chat/messages',null,U,[200],'Chat','Read');
  push('TC142','Chat messages - get admin','GET','/api/chat/messages',null,A,[200],'Chat','Read');
  push('TC143','Chat messages - no token','GET','/api/chat/messages',null,{},[401],'Chat','Auth');
  push('TC144','Chat - send message (safety)','POST','/api/chat/messages',{content:'Is Marina Bay safe at night?'},U,[201],'Chat','Write');
  push('TC145','Chat - send message (weather)','POST','/api/chat/messages',{content:'What is the weather today?'},U,[201],'Chat','Write');
  push('TC146','Chat - send message (hospital)','POST','/api/chat/messages',{content:'Nearest hospital please'},U,[201],'Chat','Write');
  push('TC147','Chat - send message (police)','POST','/api/chat/messages',{content:'Where is the police station?'},U,[201],'Chat','Write');
  push('TC148','Chat - send message (admin)','POST','/api/chat/messages',{content:'Admin checking chat'},A,[201],'Chat','Write');
  push('TC149','Chat - empty message','POST','/api/chat/messages',{content:''},U,[400,422],'Chat','Validation');
  push('TC150','Chat - no token post','POST','/api/chat/messages',{content:'test'},{},[401],'Chat','Auth');
  push('TC151','Chat - concurrent get #1','GET','/api/chat/messages',null,U,[200],'Chat','Concurrency');
  push('TC152','Chat - concurrent get #2','GET','/api/chat/messages',null,U,[200],'Chat','Concurrency');
  push('TC153','Chat - load test msg #1','POST','/api/chat/messages',{content:'Load test message 1'},U,[201],'Chat','Load');
  push('TC154','Chat - load test msg #2','POST','/api/chat/messages',{content:'Load test message 2'},U,[201],'Chat','Load');
  push('TC155','Chat - load test get','GET','/api/chat/messages',null,U,[200],'Chat','Load');

  // ── 11. PREFERENCES (10 scenarios) ───────────────────────────────────────
  push('TC156','Preferences - get user','GET','/api/preferences',null,U,[200],'Preferences','Read');
  push('TC157','Preferences - get admin','GET','/api/preferences',null,A,[200],'Preferences','Read');
  push('TC158','Preferences - no token','GET','/api/preferences',null,{},[401],'Preferences','Auth');
  push('TC159','Preferences - update pushNotifications','PATCH','/api/preferences',{pushNotifications:true},U,[200],'Preferences','Write');
  push('TC160','Preferences - update language','PATCH','/api/preferences',{language:'en'},U,[200],'Preferences','Write');
  push('TC161','Preferences - update theme','PATCH','/api/preferences',{theme:'dark'},U,[200],'Preferences','Write');
  push('TC162','Preferences - update biometric','PATCH','/api/preferences',{biometricEnabled:true},U,[200],'Preferences','Write');
  push('TC163','Preferences - no token patch','PATCH','/api/preferences',{language:'en'},{},[401],'Preferences','Auth');
  push('TC164','Preferences - concurrent get #1','GET','/api/preferences',null,U,[200],'Preferences','Concurrency');
  push('TC165','Preferences - load test','PATCH','/api/preferences',{pushNotifications:false},U,[200],'Preferences','Load');

  // ── 12. ADMIN ENDPOINTS (20 scenarios) ───────────────────────────────────
  push('TC166','Admin analytics - admin role','GET','/api/admin/analytics',null,A,[200],'Admin','Analytics');
  push('TC167','Admin analytics - user role (denied)','GET','/api/admin/analytics',null,U,[403],'Admin','RBAC');
  push('TC168','Admin analytics - no token (denied)','GET','/api/admin/analytics',null,{},[401],'Admin','Auth');
  push('TC169','Admin users list - admin','GET','/api/admin/users',null,A,[200],'Admin','Users');
  push('TC170','Admin users list - user (denied)','GET','/api/admin/users',null,U,[403],'Admin','RBAC');
  push('TC171','Admin users list - no token','GET','/api/admin/users',null,{},[401],'Admin','Auth');
  push('TC172','Admin users - page 1','GET','/api/admin/users?page=1&limit=5',null,A,[200],'Admin','Pagination');
  push('TC173','Admin users - search','GET','/api/admin/users?search=alex',null,A,[200],'Admin','Search');
  push('TC174','Admin users - patch fake id','PATCH','/api/admin/users/fake-uuid',{isActive:true},A,[400,404,500],'Admin','Write');
  push('TC175','Admin users - patch user role denied','PATCH','/api/admin/users/fake-uuid',{isActive:true},U,[403],'Admin','RBAC');
  push('TC176','Admin alert - create','POST','/api/admin/alerts',{title:'System Alert',message:'Load test msg',type:'SYSTEM',severity:'LOW',userId:null},A,[201],'Admin','Alerts');
  push('TC177','Admin alert - user denied','POST','/api/admin/alerts',{title:'Alert',message:'msg',type:'SYSTEM',severity:'LOW'},U,[403],'Admin','RBAC');
  push('TC178','Admin alert - no token','POST','/api/admin/alerts',{title:'A',message:'M',type:'SYSTEM',severity:'LOW'},{},[401],'Admin','Auth');
  push('TC179','Admin analytics - concurrent #1','GET','/api/admin/analytics',null,A,[200],'Admin','Concurrency');
  push('TC180','Admin analytics - concurrent #2','GET','/api/admin/analytics',null,A,[200],'Admin','Concurrency');
  push('TC181','Admin users - concurrent #1','GET','/api/admin/users',null,A,[200],'Admin','Concurrency');
  push('TC182','Admin users - concurrent #2','GET','/api/admin/users',null,A,[200],'Admin','Concurrency');
  push('TC183','Admin analytics - load test #1','GET','/api/admin/analytics',null,A,[200],'Admin','Load');
  push('TC184','Admin analytics - load test #2','GET','/api/admin/analytics',null,A,[200],'Admin','Load');
  push('TC185','Admin users - load test','GET','/api/admin/users',null,A,[200],'Admin','Load');

  // ── 13. DEVICE TOKENS (10 scenarios) ─────────────────────────────────────
  push('TC186','Device token - register iOS','POST','/api/device-tokens',{token:`ios-${Date.now()}`,platform:'ios'},U,[201],'DeviceToken','Write');
  push('TC187','Device token - register Android','POST','/api/device-tokens',{token:`android-${Date.now()}`,platform:'android'},U,[201],'DeviceToken','Write');
  push('TC188','Device token - admin','POST','/api/device-tokens',{token:`admin-${Date.now()}`,platform:'web'},A,[201],'DeviceToken','Write');
  push('TC189','Device token - no token','POST','/api/device-tokens',{token:'tok',platform:'ios'},{},[401],'DeviceToken','Auth');
  push('TC190','Device token - load #1','POST','/api/device-tokens',{token:`lt1-${Date.now()}`,platform:'ios'},U,[201],'DeviceToken','Load');
  push('TC191','Device token - load #2','POST','/api/device-tokens',{token:`lt2-${Date.now()}`,platform:'android'},U,[201],'DeviceToken','Load');
  push('TC192','Device token - load #3','POST','/api/device-tokens',{token:`lt3-${Date.now()}`,platform:'web'},A,[201],'DeviceToken','Load');
  push('TC193','Device token - duplicate upsert','POST','/api/device-tokens',{token:'stable-token-123',platform:'ios'},U,[201],'DeviceToken','Write');
  push('TC194','Device token - duplicate upsert 2','POST','/api/device-tokens',{token:'stable-token-123',platform:'ios'},U,[201],'DeviceToken','Write');
  push('TC195','Device token - missing platform','POST','/api/device-tokens',{token:'tok-no-platform'},U,[201,400],'DeviceToken','Validation');

  // ── 14. TRACKING (10 scenarios) ───────────────────────────────────────────
  push('TC196','Tracking - start session user','POST','/api/tracking/start',{},U,[201],'Tracking','Session');
  push('TC197','Tracking - start session admin','POST','/api/tracking/start',{},A,[201],'Tracking','Session');
  push('TC198','Tracking - start no token','POST','/api/tracking/start',{},{},[401],'Tracking','Auth');
  push('TC199','Tracking - stop invalid id','POST','/api/tracking/stop',{sessionId:'00000000-0000-0000-0000-000000000001'},U,[400,404,500],'Tracking','Session');
  push('TC200','Tracking - stop no token','POST','/api/tracking/stop',{sessionId:'xxx'},{},[401],'Tracking','Auth');
  push('TC201','Tracking - start concurrent #1','POST','/api/tracking/start',{},U,[201],'Tracking','Concurrency');
  push('TC202','Tracking - start concurrent #2','POST','/api/tracking/start',{},U,[201],'Tracking','Concurrency');
  push('TC203','Tracking - start load test #1','POST','/api/tracking/start',{},U,[201],'Tracking','Load');
  push('TC204','Tracking - start load test #2','POST','/api/tracking/start',{},A,[201],'Tracking','Load');
  push('TC205','Tracking - start load test #3','POST','/api/tracking/start',{},U,[201],'Tracking','Load');

  // ── 15. SUSTAINED LOAD — Mixed Endpoint Bursts (100 scenarios) ────────────
  const loadTargets = [
    ['/api/dashboard',           'GET',  null, U, [200]],
    ['/api/safety-score',        'GET',  null, U, [200]],
    ['/api/map/nearby?lat=1.28&lng=103.86','GET',null,U,[200]],
    ['/api/places',              'GET',  null, U, [200]],
    ['/api/alerts',              'GET',  null, U, [200]],
    ['/api/travel-history',      'GET',  null, U, [200]],
    ['/api/chat/messages',       'GET',  null, U, [200]],
    ['/api/preferences',         'GET',  null, U, [200]],
    ['/api/profile/digital-id',  'GET',  null, U, [200]],
    ['/api/emergency/contacts',  'GET',  null, U, [200]],
  ];
  for (let i = 0; i < 100; i++) {
    const t = loadTargets[i % loadTargets.length];
    const n = i + 1;
    const vuNum = (i % VUS) + 1;
    push(`TC${206 + i}`,`Sustained Load #${n} — VU-${vuNum} — ${t[1]} ${t[0]}`,t[1],t[0],t[2],t[3],t[4],'SustainedLoad',`VU-${vuNum}`);
  }

  return scenarios;
}

// ── Per-scenario result tracker ───────────────────────────────────────────────
const scenarioStats = {}; // scId → { name, durations, statuses, passes, fails }

function initStats(sc) {
  scenarioStats[sc.id] = {
    id: sc.id, name: sc.name, method: sc.method, path: sc.path,
    category: sc.category, subCategory: sc.subCategory,
    expectedStatus: sc.expectedStatus,
    durations: [], statuses: [], errors: [], passes: 0, fails: 0,
  };
}

function recordResult(sc, ms, status, error) {
  const s = scenarioStats[sc.id];
  s.durations.push(ms);
  s.statuses.push(status || 0);
  if (error) s.errors.push(error);
  const pass = sc.expectedStatus.includes(status);
  if (pass) s.passes++; else s.fails++;
}

// ── Global metrics ────────────────────────────────────────────────────────────
let totalRequests = 0;
let totalErrors   = 0;
const allDurations = [];

// ── Virtual User Loop ─────────────────────────────────────────────────────────
async function vuLoop(vuId, scenarios, tokens, endTime) {
  let idx = vuId % scenarios.length;
  while (Date.now() < endTime) {
    const sc = scenarios[idx % scenarios.length];
    const r  = await httpReq(sc.method, sc.path, sc.body, sc.headers);
    totalRequests++;
    allDurations.push(r.ms);
    if (r.error) totalErrors++;
    recordResult(sc, r.ms, r.status, r.error);
    idx++;
    // tiny yield so Node event loop breathes
    await new Promise(res => setImmediate(res));
  }
}

// ── Stats helpers ─────────────────────────────────────────────────────────────
function pct(arr, p) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx    = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

function stats(arr) {
  if (!arr.length) return { min: 0, max: 0, avg: 0, p95: 0, p99: 0, median: 0 };
  const sum = arr.reduce((a, b) => a + b, 0);
  return {
    min:    Math.min(...arr),
    max:    Math.max(...arr),
    avg:    Math.round(sum / arr.length),
    median: pct(arr, 50),
    p95:    pct(arr, 95),
    p99:    pct(arr, 99),
  };
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log('═'.repeat(60));
  console.log('  TravelShield — Baseline / Load Test');
  console.log(`  VUs: ${VUS}  |  Duration: ${DURATION / 1000}s  |  Target: ${BASE_URL}`);
  console.log('═'.repeat(60));

  // Acquire tokens
  console.log('\n  Acquiring auth tokens...');
  const tokens = await acquireTokens();
  console.log(`  ✓ User token: ${tokens.user ? 'YES' : 'NO'}`);
  console.log(`  ✓ Admin token: ${tokens.admin ? 'YES' : 'NO'}`);

  // Build scenarios
  const scenarios = buildScenarios(tokens);
  console.log(`  ✓ Scenarios defined: ${scenarios.length}`);
  scenarios.forEach(initStats);

  // Progress ticker
  const startTime = Date.now();
  const endTime   = startTime + DURATION;
  const ticker    = setInterval(() => {
    const elapsed   = Math.round((Date.now() - startTime) / 1000);
    const remaining = Math.round((endTime - Date.now()) / 1000);
    const rps       = (totalRequests / Math.max(elapsed, 1)).toFixed(1);
    const avgMs     = allDurations.length ? Math.round(allDurations.reduce((a,b)=>a+b,0)/allDurations.length) : 0;
    process.stdout.write(`\r  ⏱ ${elapsed}s elapsed | ${remaining}s left | Requests: ${totalRequests} | RPS: ${rps} | AvgMs: ${avgMs}ms  `);
  }, 1000);

  // Launch 100 virtual users
  console.log(`\n  Starting ${VUS} virtual users...\n`);
  const vus = [];
  for (let i = 0; i < VUS; i++) {
    vus.push(vuLoop(i, scenarios, tokens, endTime));
  }
  await Promise.all(vus);
  clearInterval(ticker);

  const elapsed = (Date.now() - startTime) / 1000;
  const rps     = (totalRequests / elapsed).toFixed(2);
  const gs      = stats(allDurations);

  console.log('\n\n' + '═'.repeat(60));
  console.log('  LOAD TEST RESULTS');
  console.log('═'.repeat(60));
  console.log(`  Duration          : ${elapsed.toFixed(1)}s`);
  console.log(`  Total Requests    : ${totalRequests.toLocaleString()}`);
  console.log(`  Requests/sec (RPS): ${rps}`);
  console.log(`  Total Errors      : ${totalErrors} (${((totalErrors/totalRequests)*100).toFixed(2)}%)`);
  console.log(`  Response Time (ms):`);
  console.log(`    Min    : ${gs.min}ms`);
  console.log(`    Avg    : ${gs.avg}ms`);
  console.log(`    Median : ${gs.median}ms`);
  console.log(`    P95    : ${gs.p95}ms`);
  console.log(`    P99    : ${gs.p99}ms`);
  console.log(`    Max    : ${gs.max}ms`);

  // Build report data
  const summary = {
    duration_s      : parseFloat(elapsed.toFixed(1)),
    total_requests  : totalRequests,
    rps             : parseFloat(rps),
    total_errors    : totalErrors,
    error_pct       : parseFloat(((totalErrors / totalRequests) * 100).toFixed(2)),
    vus             : VUS,
    response_ms_min : gs.min,
    response_ms_avg : gs.avg,
    response_ms_median: gs.median,
    response_ms_p95 : gs.p95,
    response_ms_p99 : gs.p99,
    response_ms_max : gs.max,
  };

  // Per-scenario report (305 rows)
  const scenarioReport = scenarios.map(sc => {
    const s   = scenarioStats[sc.id];
    const st  = stats(s.durations);
    const total = s.passes + s.fails;
    return {
      id           : sc.id,
      name         : sc.name,
      method       : sc.method,
      endpoint     : sc.path,
      category     : sc.category,
      sub_category : sc.subCategory,
      expected_status: sc.expectedStatus.join(','),
      total_executions: total,
      passes       : s.passes,
      fails        : s.fails,
      pass_rate_pct: total ? parseFloat(((s.passes / total) * 100).toFixed(1)) : 0,
      min_ms       : st.min,
      avg_ms       : st.avg,
      median_ms    : st.median,
      p95_ms       : st.p95,
      p99_ms       : st.p99,
      max_ms       : st.max,
      error_count  : s.errors.length,
      last_status  : s.statuses[s.statuses.length - 1] || 0,
      verdict      : (s.fails === 0) ? 'PASS' : (s.passes === 0 ? 'FAIL' : 'PARTIAL'),
    };
  });

  // Write JSON
  const reportPath = path.join(__dirname, 'load-report.json');
  fs.writeFileSync(reportPath, JSON.stringify({ summary, scenarios: scenarioReport }, null, 2));
  console.log(`\n  Report JSON: ${reportPath}`);

  // Generate Excel
  const xlsxPath = path.join(__dirname, 'load-report.xlsx');
  const { generateLoadExcel } = require('./generate-load-excel');
  await generateLoadExcel(summary, scenarioReport, xlsxPath);
  console.log(`  Report XLSX: ${xlsxPath}`);
}

main().catch(err => { console.error('\nFATAL:', err); process.exit(1); });
