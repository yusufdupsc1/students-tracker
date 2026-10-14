# Stage 1: Build the application
FROM node:22-alpine AS builder

# Set working directory
WORKDIR /app

# Copy package files
COPY package.json package-lock.json ./

# Install dependencies (includes devDependencies for build)
RUN npm ci

# Copy source code
COPY . .

# Build the application
RUN npm run build

# Stage 2: Production image (non-root unprivileged NGINX)
FROM nginxinc/nginx-unprivileged:alpine AS runner

# Copy built assets from builder
COPY --from=builder --chown=nginx:nginx /app/dist /usr/share/nginx/html

# Copy nginx configuration & shared security headers snippet
COPY --chown=nginx:nginx nginx-security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --chown=nginx:nginx nginx.conf /etc/nginx/conf.d/default.conf

# Expose non-privileged port 8080
EXPOSE 8080

# Healthcheck
HEALTHCHECK --interval=30s --timeout=3s --retries=3 --start-period=10s CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1

# Start nginx
CMD ["nginx", "-g", "daemon off;"]
