export const features = {
  bulkImport: process.env.FEATURE_BULK_IMPORT === 'true',   // CSV import of requests for purchasing (beta, off at the client)
  emailDigest: process.env.FEATURE_EMAIL_DIGEST === 'true', // daily email of requests waiting for authorization
};
