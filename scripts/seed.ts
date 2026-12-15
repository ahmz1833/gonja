import {
  S3Client,
  CreateBucketCommand,
  PutBucketPolicyCommand,
  DeleteBucketPolicyCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3'
import { assets } from '../tests/fixtures/assets.ts'

const endpoint = process.env.GONJA_SEED_ENDPOINT ?? 'http://127.0.0.1:19000'
if (!['http://minio:9000', 'http://127.0.0.1:19000'].includes(endpoint))
  throw Error('Only local QA endpoints can be seeded.')
const s3 = new S3Client({
  endpoint,
  region: 'us-east-1',
  forcePathStyle: true,
  credentials: { accessKeyId: 'gonja-local', secretAccessKey: 'gonja-local-secret' },
})
for (let attempt = 0; attempt < 50; attempt++) {
  if (
    await fetch(endpoint + '/minio/health/ready')
      .then((r) => r.ok)
      .catch(() => false)
  )
    break
  await new Promise((resolve) => setTimeout(resolve, 500))
}
for (const Bucket of ['public-assets', 'private-vault']) {
  try {
    await s3.send(new CreateBucketCommand({ Bucket }))
  } catch (e) {
    if (!(e instanceof Error && ['BucketAlreadyExists', 'BucketAlreadyOwnedByYou'].includes(e.name)))
      throw e
  }
  if (Bucket === 'public-assets') {
    const Policy = JSON.stringify({
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Principal: '*',
          Action: ['s3:GetObject'],
          Resource: ['arn:aws:s3:::public-assets/public/*'],
        },
      ],
    })
    await s3.send(new PutBucketPolicyCommand({ Bucket, Policy }))
    for (const [Key, ContentType, Body] of assets)
      await s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }))
  } else {
    await s3.send(new DeleteBucketPolicyCommand({ Bucket }))
    await s3.send(
      new PutObjectCommand({
        Bucket,
        Key: 'Confidential.txt',
        ContentType: 'text/plain',
        Body: 'Requires a signed request.',
      }),
    )
  }
}
const Origin = 'http://127.0.0.1:4310'
const response = await fetch(endpoint + '/public-assets/public/Welcome.txt', { headers: { Origin } })
if (
  !response.ok ||
  response.headers.get('Access-Control-Allow-Origin') !== Origin ||
  !response.headers.get('Access-Control-Expose-Headers')?.toLowerCase().split(/,\s*/).includes('etag')
) {
  throw Error('Expected public read access and CORS exposing ETag.')
}
console.log('Gonja QA buckets seeded. CORS exposes ETag.')
