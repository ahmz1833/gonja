FROM docker.io/library/golang:1.27-alpine AS build
ENV CGO_ENABLED=0
ARG VERSION=v0.0.0-20260212201848-7aac2a2c5b7c
RUN go mod download github.com/minio/minio@$VERSION && \
    cd "$(go env GOMODCACHE)/github.com/minio/minio@$VERSION" && \
    go build -trimpath -ldflags="-s -w" -o /minio .

FROM docker.io/library/alpine:latest
COPY --from=build /minio /usr/local/bin/minio
EXPOSE 9000 9001
ENTRYPOINT ["minio"]
