FROM node:lts-alpine AS build

WORKDIR /usr/src/app
COPY . .
RUN npm ci --prefer-offline
RUN npm run build

FROM node:lts-alpine
WORKDIR /usr/src/app

RUN npm install -g http-server nodemon

COPY --from=build /usr/src/app/build .

EXPOSE 3000

CMD ["nodemon", "--exec", "http-server", "--port", "3000", "--host", "0.0.0.0"]
