# ==========================================
# 1. Build Stage: Biên dịch ứng dụng Angular
# ==========================================
FROM node:24-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund

COPY . .
RUN npm run build -- --configuration production,docker

# ==========================================
# 2. Runtime Stage: Nginx phục vụ static file
# ==========================================
FROM nginx:alpine

COPY --from=build /app/dist/fe-tnenglish/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
