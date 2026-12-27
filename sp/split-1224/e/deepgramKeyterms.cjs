var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// electron/audio/deepgramKeyterms.ts
var deepgramKeyterms_exports = {};
__export(deepgramKeyterms_exports, {
  DEEPGRAM_KEYTERMS: () => DEEPGRAM_KEYTERMS,
  isEnglishLanguage: () => isEnglishLanguage,
  keytermsFor: () => keytermsFor
});
module.exports = __toCommonJS(deepgramKeyterms_exports);
var DEEPGRAM_KEYTERMS = [
  "tie rule",
  "tie-breaking",
  "deduplicate",
  "document ids",
  "chunk ids",
  "AKS",
  "reranking"
];
function isEnglishLanguage(languageCode) {
  return /^en(-|$)/i.test(languageCode);
}
function keytermsFor(languageCode) {
  return isEnglishLanguage(languageCode) ? DEEPGRAM_KEYTERMS : void 0;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DEEPGRAM_KEYTERMS,
  isEnglishLanguage,
  keytermsFor
});
