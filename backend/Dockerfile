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

ARG MINIO_ENDPOINT="seaweedfs:8333"
ARG MINIO_ACCESS_KEY="minioadmin"
ARG MINIO_SECRET_KEY="minioadmin"
ARG MINIO_SECURE="false"
ENV MINIO_ENDPOINT=$MINIO_ENDPOINT
ENV MINIO_ACCESS_KEY=$MINIO_ACCESS_KEY
ENV MINIO_SECRET_KEY=$MINIO_SECRET_KEY
ENV MINIO_SECURE=$MINIO_SECURE

ARG LOGGING_LEVEL="INFO"
ENV LOGGING_LEVEL=$LOGGING_LEVEL

ARG APP_ORGANIZATIONS="config/organizations_default.yaml"
ENV APP_ORGANIZATIONS=$APP_ORGANIZATIONS

EXPOSE 8080
CMD ["python", "app.py", "server"]
