export const version = "2.0.0";
export const preview = true;
export const desktopVersion = version + (preview ? "-preview" : "");
export const packageLabel = preview
  ? version.replace(/\.0$/, "") + "-preview"
  : version;
export const zipName = "Mochi-" + packageLabel + "-arm64.zip";
