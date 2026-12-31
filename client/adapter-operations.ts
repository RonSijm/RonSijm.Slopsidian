import { HostError, requestJson, type VaultSnapshot } from "./contracts";
import { adapterFullPath } from "./adapter-native";

export type AdapterOperation = "mkdir" | "remove" | "rmdir" | "rename" | "copy" | "trash-local" | "trash-system";
export interface AdapterOperationRequest { operation: AdapterOperation; path: string; newPath?: string; recursive?: boolean }
export interface AdapterOperationFile { path: string; version: string; size: number }
export interface AdapterOperationReview {
  root: string; token: string; operation: AdapterOperation; path: string; newPath: string | null; folder: boolean;
  files: AdapterOperationFile[]; folders: string[];
}
export interface AdapterOperationResult {
  root: string; token: string; operation: AdapterOperation; path: string; newPath: string | null; folder: boolean;
  snapshot: VaultSnapshot; recycledPath?: string | null;
}
export const adapterPathVisible = (path: string): boolean => !path.split("/").some(part => part.startsWith("."));
export const adapterPathContains = (parent: string, path: string): boolean => path === parent || path.startsWith(parent + "/");

export interface AdapterOperationSession { review: AdapterOperationReview; current(): void; commit(): Promise<AdapterOperationResult> }
export function validateAdapterOperation(request: AdapterOperationRequest): void {
  if (!["mkdir","remove","rmdir","rename","copy","trash-local","trash-system"].includes(request.operation)) { throw new Error("Choose a supported adapter operation."); }
  for (const path of [request.path, ...(request.newPath === undefined ? [] : [request.newPath])]) {
    if (!path || path === "/") { throw new Error("The selected vault root cannot be mutated."); }
    adapterFullPath("/", path);
  }
  if ((request.operation === "rename" || request.operation === "copy") !== (request.newPath !== undefined)) { throw new Error("Only rename and copy require an adapter destination."); }
  if (request.recursive !== undefined && typeof request.recursive !== "boolean") { throw new Error("The recursive option must be Boolean."); }
}
export async function prepareAdapterOperation(root: string, request: AdapterOperationRequest, current: () => void): Promise<AdapterOperationSession> {
  validateAdapterOperation(request); current();
  const review = await requestJson<AdapterOperationReview>("/api/adapter/operations/prepare", "POST", { root, ...request }); current();
  if (!review || review.root !== root || review.operation !== request.operation || typeof review.path !== "string" || review.path.toLowerCase() !== request.path.toLowerCase()
    || !/^[a-f0-9]{32}$/.test(review.token) || typeof review.folder !== "boolean" || !Array.isArray(review.files) || !Array.isArray(review.folders)
    || review.files.length > 4096 || review.folders.length + review.files.length > 16385 || (request.newPath !== undefined ? review.newPath !== request.newPath : request.operation === "trash-local" ? !review.newPath?.startsWith(".trash/") : review.newPath !== null)) { throw new Error("The host returned an invalid adapter operation review."); }
  if (new Set(review.files.map(file => file.path)).size !== review.files.length || new Set(review.folders).size !== review.folders.length) { throw new Error("The adapter review has duplicate paths."); }
  for (const file of review.files) {
    if (!file || typeof file.path !== "string" || !adapterPathContains(review.path,file.path) || !/^[a-f0-9]{64}$/.test(file.version) || !Number.isSafeInteger(file.size) || file.size < 0) { throw new Error("The adapter review has an invalid file."); }
    adapterFullPath("/",file.path);
  }
  for (const path of review.folders) { if (typeof path !== "string" || !adapterPathContains(review.path,path)) { throw new Error("The adapter review has an invalid directory."); } adapterFullPath("/",path); }
  if (review.operation==="mkdir" ? !review.folder || review.files.length!==0 || review.folders.length!==0 : review.folder ? !review.folders.includes(review.path) || review.files.some(file=>file.path===review.path) : review.folders.length!==0 || review.files.length!==1 || review.files[0].path!==review.path) { throw new Error("The adapter review does not match its file/folder kind."); }
  let committed = false;
  return { review, current, commit: async () => {
    current(); if(committed)throw new Error("This adapter review was already committed.");committed=true;
    let result: AdapterOperationResult;
    try { result=await requestJson<AdapterOperationResult>("/api/adapter/operations/commit","POST",{root,token:review.token}); }
    catch(error){if(error instanceof HostError&&[400,403,404,409,413,428,501].includes(error.status))throw error;throw new Error("The adapter operation's outcome could not be confirmed. Inspect source and destination before retrying: "+review.path,{cause:error});}
    try {
      current();
      if(!result||result.root!==root||result.token!==review.token||result.operation!==review.operation||result.path!==review.path||result.newPath!==review.newPath||result.folder!==review.folder||result.snapshot?.root!==root||!Array.isArray(result.snapshot.files))throw new Error("The adapter acknowledgement did not match its reviewed operation.");
    }catch(error){throw new Error("Adapter storage changed, but its selected workspace or acknowledgement could not be confirmed. Inspect source and destination before retrying: "+review.path,{cause:error});}
    return result;
  }};
}
