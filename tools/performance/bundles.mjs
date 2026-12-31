/** Distinguish shipping storage from one uncompressed copy of runtime assets. */
export function webBundleSizes(files) {
  const sum=entries=>entries.reduce((bytes,file)=>bytes+file.bytes,0);
  const maps=files.filter(file=>/\.map(?:\.(?:br|gz))?$/.test(file.path));
  const runtime=files.filter(file=>! /\.(?:br|gz)$/.test(file.path)&&!file.path.endsWith(".map"));
  return {
    webPublishedBytes:sum(files),
    webRuntimeBytes:sum(runtime),
    webSourceMapBytes:sum(maps),
    webPrecompressedBytes:sum(files.filter(file=>/\.(?:br|gz)$/.test(file.path))),
  };
}
