import { v2 as cloudinary } from 'cloudinary';
import env from '../config/env.js';
import { AppError } from '../errors/AppError.js';
import { toDataUri } from '../middlewares/upload.js';

if (env.cloudinaryConfigured) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export interface UploadedAsset {
  url: string;
  publicId: string;
}

function ensureConfigured(): void {
  if (!env.cloudinaryConfigured) {
    throw AppError.internal('Cloudinary is not configured', 'CLOUDINARY_NOT_CONFIGURED');
  }
}

export async function uploadImage(file: Express.Multer.File, folder = 'general'): Promise<UploadedAsset> {
  ensureConfigured();
  const result = await cloudinary.uploader.upload(toDataUri(file), {
    folder: `${env.CLOUDINARY_FOLDER}/${folder}`,
    resource_type: 'image',
    unique_filename: true,
  });
  return { url: result.secure_url, publicId: result.public_id };
}

export async function uploadImages(files: Express.Multer.File[], folder = 'products'): Promise<UploadedAsset[]> {
  return Promise.all(files.map((file) => uploadImage(file, folder)));
}

export async function deleteImage(publicId?: string): Promise<void> {
  if (!publicId) return;
  ensureConfigured();
  await cloudinary.uploader.destroy(publicId);
}

export async function deleteImages(publicIds: Array<string | undefined>): Promise<void> {
  await Promise.all(publicIds.filter(Boolean).map((id) => deleteImage(id as string)));
}
