ARG PREFIX=""

FROM ${PREFIX}python:3.10-slim-bookworm

WORKDIR /app

ADD requirements.txt /app
RUN apt-get update && apt-get install -y --no-install-recommends \
    libreoffice-common \
    libreoffice-writer \
    libreoffice-impress \
    libreoffice-calc \
    && rm -rf /var/lib/apt/lists/*

RUN pip3 install --break-system-packages --trusted-host pypi.python.org -r requirements.txt

COPY models /app/models
COPY routes /app/routes
COPY services /app/services
COPY utils /app/utils
COPY config /app/config
COPY app.py /app/app.py

ARG KEYCLOAK_URL='http://keycloak:8085'
ARG KEYCLOAK_REALM='master'
ARG KEYCLOAK_CLIENT_ID='storylines-app'
ENV KEYCLOAK_URL=$KEYCLOAK_URL
ENV KEYCLOAK_REALM=$KEYCLOAK_REALM
ENV KEYCLOAK_CLIENT_ID=$KEYCLOAK_CLIENT_ID

ARG MONGODB_URL="mongodb://admin:password@mongo:27017"
ARG MONGODB_DATABASE="storylines"
ENV MONGODB_URL=$MONGODB_URL
ENV MONGODB_DATABASE=$MONGODB_DATABASE

ARG MINIO_ENDPOINT="garage:3900"
ARG MINIO_ACCESS_KEY="GK9b112b77a43a1b913c078326"
ARG MINIO_SECRET_KEY="578c68ee263f3d40807e7f3ab7918d6d1c89e87a277cd8d8d3663745150abeb6"
ARG MINIO_SECURE="false"
ARG MINIO_REGION="garage"
ENV MINIO_ENDPOINT=$MINIO_ENDPOINT
ENV MINIO_ACCESS_KEY=$MINIO_ACCESS_KEY
ENV MINIO_SECRET_KEY=$MINIO_SECRET_KEY
ENV MINIO_SECURE=$MINIO_SECURE
ENV MINIO_REGION=$MINIO_REGION

ARG LOGGING_LEVEL="INFO"
ENV LOGGING_LEVEL=$LOGGING_LEVEL

ARG APP_ORGANIZATIONS="config/organizations_default.yaml"
ENV APP_ORGANIZATIONS=$APP_ORGANIZATIONS

EXPOSE 8080
CMD ["python", "app.py", "server"]
