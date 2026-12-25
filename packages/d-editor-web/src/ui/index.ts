export { DEditor, type DEditorProps } from './DEditor.js';
export { DEditorViewer, type DEditorViewerProps } from './DEditorViewer.js';
export {
  convertHeicBlobToJpeg,
  isHeicBytes,
  isHeicFile,
  isLikelyHeicSrc,
  isSafeImageSrc,
  normalizeImageFileForUpload,
  tryDecodeHeicSrcToObjectUrl,
  type DEditorImageConfig,
  type ImageUploadContext,
  type ImageUploadHandler,
  type ImageUploadResult,
} from './imageUpload.js';
