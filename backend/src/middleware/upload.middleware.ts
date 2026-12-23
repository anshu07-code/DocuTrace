import { extname } from "node:path";
import type { RequestHandler } from "express";
import multer from "multer";

import { config } from "../config";
import { AppError } from "../utils/errors";

const upload = multer({
  // File disk par nahi, memory me aati hai.
  // Phir hum Supabase Storage par upload karte hain.
  storage: multer.memoryStorage(),

  limits: {
    fileSize: config.maxUploadBytes,
    files: 1,
    fields: 10,
  },

  fileFilter: (_req, file, cb) => {
    const ext = extname(file.originalname).toLowerCase();

    if (ext !== ".pdf" && ext !== ".docx") {
      cb(
        new AppError(
          415,
          "UNSUPPORTED_FILE_TYPE",
          "Only PDF and DOCX files are allowed"
        )
      );
      return;
    }

    // Asli verification service me magic bytes se hoga.
    cb(null, true);
  },
});

/**
 * Multer errors ko hamare AppError format me convert karta hai.
 */
export const uploadDocumentFile: RequestHandler = (
  req,
  res,
  next
) => {
  upload.single("file")(req, res, (error: unknown) => {
    if (!error) {
      next();
      return;
    }

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        const maxMb = Math.floor(
          config.maxUploadBytes / (1024 * 1024)
        );

        next(
          new AppError(
            413,
            "FILE_TOO_LARGE",
            `File must be ${maxMb} MB or smaller`
          )
        );
        return;
      }

      next(
        new AppError(
          400,
          "UPLOAD_ERROR",
          error.message
        )
      );
      return;
    }

    next(error);
  });
};