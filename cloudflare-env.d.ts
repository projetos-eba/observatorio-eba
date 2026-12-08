declare namespace Cloudflare {
  interface Env {
    EBA_GOOGLE_CLIENT_ID?: string;
    EBA_GOOGLE_CLIENT_SECRET?: string;
    EBA_GOOGLE_ADS_DEVELOPER_TOKEN?: string;
    EBA_CANVA_CLIENT_ID?: string;
    EBA_CANVA_CLIENT_SECRET?: string;
    EBA_DEV_ADMIN?: string;
    EBA_TRASH_ENABLED?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
    EBA_INTEGRATION_KEY?: string;
    EBA_INTEGRATION_SCHEDULER?: string;
  }
}
