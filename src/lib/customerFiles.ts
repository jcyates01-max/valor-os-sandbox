import { supabase } from "@/integrations/supabase/client";

export type CustomerFileType =
  | "site_picture"
  | "frameplan"
  | "estimate"
  | "render"
  | "final_esign"
  | "contract"
  | "other";

const BUCKET = "customer-files";
const TABLE = "customer_files";

function sanitizeFilename(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, "_");
}

const EXTENSION_MIME: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  svg: "image/svg+xml",
  skb: "application/octet-stream",
  pln: "application/octet-stream",
};

function resolveContentType(file: File): string {
  if (file.type) return file.type;
  const idx = file.name.lastIndexOf(".");
  const ext = idx >= 0 ? file.name.slice(idx + 1).toLowerCase() : "";
  return EXTENSION_MIME[ext] ?? "application/octet-stream";
}

export async function uploadCustomerFile(params: {
  customerId: string;
  fileType: CustomerFileType;
  file: File;
  estimateId?: string | null;
}) {
  const { customerId, fileType, file, estimateId } = params;
  const sanitized = sanitizeFilename(file.name);
  const key = `${customerId}/${fileType}/${crypto.randomUUID()}-${sanitized}`;
  const contentType = resolveContentType(file);

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(key, file, {
      contentType,
      upsert: false,
    });
  if (uploadError) throw uploadError;

  const { data: row, error: insertError } = await supabase
    .from(TABLE)
    .insert({
      customer_id: customerId,
      estimate_id: estimateId ?? null,
      file_type: fileType,
      storage_path: key,
      file_name: file.name,
      mime_type: file.type || null,
      size_bytes: file.size ?? null,
    })
    .select()
    .single();

  if (insertError) {
    await supabase.storage.from(BUCKET).remove([key]);
    throw insertError;
  }

  return row;
}

export async function listCustomerFiles(
  customerId: string,
  fileType?: CustomerFileType,
) {
  let q = supabase.from(TABLE).select("*").eq("customer_id", customerId);
  if (fileType) q = q.eq("file_type", fileType);
  const { data, error } = await q.order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function getCustomerFileUrl(storagePath: string) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export async function deleteCustomerFile(params: {
  id: string;
  storagePath: string;
}) {
  const { id, storagePath } = params;
  const { error: removeError } = await supabase.storage
    .from(BUCKET)
    .remove([storagePath]);
  if (removeError) throw removeError;

  const { error: deleteError } = await supabase.from(TABLE).delete().eq("id", id);
  if (deleteError) throw deleteError;
}
