# ---- Build Angular App ----
ARG PREFIX=""
FROM ${PREFIX}node:18-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install --legacy-peer-deps

COPY scripts /app/scripts
COPY .prettierrc /app
COPY angular.json /app
COPY tsconfig.* /app
COPY public /app/public
COPY src /app/src

# Build arguments for environment variables
ARG FRONTEND_KEYCLOAK_URL=
ARG KEYCLOAK_REALM=
ARG KEYCLOAK_CLIENT_ID=
ARG FRONTEND_AUTH_ENABLED=
ARG FRONTEND_API_BASE_URL=
ARG FRONTEND_WEBSOCKET_URL=


# -------- ENV SELECTION --------
# Example: docker build --build-arg ENV=okd-dev .
ARG ENV=production

ENV FRONTEND_KEYCLOAK_URL=$FRONTEND_KEYCLOAK_URL
ENV KEYCLOAK_REALM=$KEYCLOAK_REALM
ENV KEYCLOAK_CLIENT_ID=$KEYCLOAK_CLIENT_ID
ENV FRONTEND_AUTH_ENABLED=$FRONTEND_AUTH_ENABLED
ENV FRONTEND_API_BASE_URL=$FRONTEND_API_BASE_URL
ENV FRONTEND_WEBSOCKET_URL=$FRONTEND_WEBSOCKET_URL

# Build the Angular app
RUN npm run build:$ENV


# run with nginx
FROM ${PREFIX}nginxinc/nginx-unprivileged:alpine

COPY --from=build /app/dist/storylines-app/browser /usr/share/nginx/html
COPY default.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
