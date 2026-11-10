FROM node:lts-alpine AS build
WORKDIR /usr/src/app
COPY package.json /usr/src/app/package.json
COPY package-lock.json /usr/src/app/package-lock.json
RUN npm ci --prefer-offline
COPY docusaurus.config.js /usr/src/app/docusaurus.config.js
COPY src /usr/src/app/src
COPY static /usr/src/app/static
COPY docs /usr/src/app/docs
RUN npm run build

FROM node:lts-alpine
WORKDIR /usr/src/app
RUN npm install -g http-server nodemon
COPY --from=build /usr/src/app/build .
EXPOSE 3000
CMD ["nodemon", "--exec", "http-server", "--port", "3000", "--host", "0.0.0.0"]
