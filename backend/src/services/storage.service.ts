import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

import { config } from "../config";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";

const supabase = createClient(
  config.supabaseUrl,
  config.supabaseServiceRoleKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    realtime: {
      // Node 20 me native WebSocket nahi hai.
      // Storage-only use me bhi supabase-js RealtimeClient banata hai,
      // isliye ws ko transport ke roop me de rahe hain.
      transport: WebSocket as any,
    },
  }
);

function bucket() {
  return supabase.storage.from(
    config.supabaseStorageBucket
  );
}

export const storageService = {
  async uploadObject(
    path: string,
    fileBuffer: Buffer,
    contentType: string
  ): Promise<void> {
    const { error } = await bucket().upload(
      path,
      fileBuffer,
      {
        contentType,
        upsert: false,
      }
    );

    if (error) {
      logger.error(
        { err: error, path },
        "supabase storage upload failed"
      );

      throw new AppError(
        502,
        "STORAGE_UPLOAD_FAILED",
        "Could not upload document to storage"
      );
    }
  },

  async createSignedDownloadUrl(
    path: string,
    expiresInSeconds: number
  ): Promise<string> {
    const { data, error } = await bucket().createSignedUrl(
      path,
      expiresInSeconds
    );

    if (error || !data?.signedUrl) {
      logger.error(
        { err: error, path },
        "supabase signed url failed"
      );

      throw new AppError(
        502,
        "STORAGE_DOWNLOAD_FAILED",
        "Could not create download link"
      );
    }

    return data.signedUrl;
  },

  async removeObject(path: string): Promise<void> {
    const { error } = await bucket().remove([path]);

    if (error) {
      logger.error(
        { err: error, path },
        "supabase storage remove failed"
      );

      throw new AppError(
        502,
        "STORAGE_DELETE_FAILED",
        "Could not remove document from storage"
      );
    }
  },
  async downloadObject(path: string): Promise<Buffer> {
    const { data, error } = await bucket().download(path);

    if (error || !data) {
      logger.error(
        { err: error, path },
        "supabase storage download failed"
      );

      throw new AppError(
        502,
        "STORAGE_DOWNLOAD_FAILED",
        "Could not download document from storage"
      );
    }

    return Buffer.from(await data.arrayBuffer());
  },
};