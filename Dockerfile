FROM node:22-alpine

WORKDIR /app

# Copy package files first for better caching
COPY backend/package*.json ./
COPY backend/prisma ./prisma/

# Install dependencies and generate Prisma client
RUN npm install
RUN npx prisma generate

# Copy the rest of the backend code
COPY backend/ ./

# Build TypeScript code
RUN npm run build

# Expose port
EXPOSE 5000

# Start server
CMD ["npm", "start"]
