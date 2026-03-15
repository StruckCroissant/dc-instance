# Base stage
FROM node:20-alpine as base
WORKDIR /app
COPY package*.json ./
RUN npm install

# Dev stage
FROM base as dev
ENV NODE_ENV=development
# Instead of COPY ., we will mount the volume in docker-compose.
CMD ["npm", "run", "dev"]

# Prod/Build stage (for a complete implementation, though Dev is the focus)
FROM base as build
COPY . .
RUN npm run build

# Prod serve stage
FROM nginx:alpine as prod
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]