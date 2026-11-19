export interface AppConfig {
    nodeEnv: 'development' | 'production';
    port: number;
}

export interface CloudinaryConfig {
  cloudinaryName: string;
  cloudinaryApiKey: string;
  cloudinaryApiSecret: string;
}

export interface PaymentConfig {
  razorpayKeyId: string;
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
}