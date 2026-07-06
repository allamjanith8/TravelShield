import twilio from 'twilio';
import { config } from '../config';
import logger from '../utils/logger';

class SmsService {
  private client: twilio.Twilio | null = null;
  private isConfigured = false;

  constructor() {
    if (config.twilio.accountSid && config.twilio.authToken) {
      this.client = twilio(config.twilio.accountSid, config.twilio.authToken);
      this.isConfigured = true;
      logger.info('Twilio WhatsApp service initialized');
    } else {
      logger.warn('Twilio credentials missing. WhatsApp service will run in mock mode.');
    }
  }

  async sendEmergencyAlert(to: string, message: string): Promise<boolean> {
    if (!this.isConfigured || !this.client) {
      logger.info(`[MOCK WHATSAPP/SMS] To: ${to} | Message: ${message}`);
      return true;
    }

    // Format the destination as a WhatsApp number (E.164)
    const cleanPhone = to.replace(/[^\d+]/g, '');
    const intlPhone = cleanPhone.startsWith('+') ? cleanPhone : `+91${cleanPhone}`;
    const whatsappTo = `whatsapp:${intlPhone}`;
    const smsTo = intlPhone;
    
    let success = false;

    // 1. Try WhatsApp
    try {
      if (config.twilio.whatsappNumber) {
        await this.client.messages.create({
          body: message,
          from: config.twilio.whatsappNumber,
          to: whatsappTo,
        });
        logger.info(`Emergency WhatsApp sent to ${whatsappTo}`);
        success = true;
      }
    } catch (error) {
      logger.error(`Failed to send WhatsApp to ${whatsappTo}:`, error);
    }

    // 2. Try SMS (Always send SMS as well to guarantee delivery in Sandbox mode)
    try {
      if (config.twilio.phoneNumber) {
        await this.client.messages.create({
          body: message,
          from: config.twilio.phoneNumber,
          to: smsTo,
        });
        logger.info(`Emergency SMS sent to ${smsTo}`);
        success = true;
      }
    } catch (smsError) {
      logger.error(`Failed to send SMS to ${smsTo}:`, smsError);
    }

    return success;
  }
}

export const smsService = new SmsService();
