FROM docker.io/library/node:24-alpine
WORKDIR /seed
RUN npm install --no-audit --no-fund --ignore-scripts @aws-sdk/client-s3@3.1190.0 && npm pkg set type=module
COPY scripts/seed.ts scripts/seed.ts
COPY tests/fixtures tests/fixtures
CMD ["node","scripts/seed.ts"]
