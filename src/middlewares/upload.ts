import multer from 'multer';
import { AppError } from '../errors/AppError.js';
import { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_SIZE_BYTES } from '../constants/index.js';

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
      cb(AppError.badRequest('Only JPEG, PNG and WebP images are allowed', 'INVALID_IMAGE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

export function toDataUri(file: Express.Multer.File): string {
  return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
}
