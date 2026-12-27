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
var streamTaps_exports = {};
__export(streamTaps_exports, {
  ANSWER_RESTART: () => ANSWER_RESTART,
  tapFirstToken: () => tapFirstToken
});
module.exports = __toCommonJS(streamTaps_exports);
const SENTINEL_CHUNK = /^__model_source:[^_]*__$/;
const ANSWER_RESTART = "__answer_restart__";
async function* tapFirstToken(stream, onFirst, onHead, t0 = Date.now()) {
  let first = true, head = "", headSent = false;
  for await (const chunk of stream) {
    const isSentinel = SENTINEL_CHUNK.test(chunk) || chunk === ANSWER_RESTART;
    if (first && chunk.length > 0 && !isSentinel) {
      first = false;
      onFirst(Date.now() - t0);
    }
    if (!headSent && !isSentinel) {
      head += chunk;
      if (head.length >= 120) {
        onHead(head.slice(0, 120));
        headSent = true;
      }
    }
    yield chunk;
  }
  if (!headSent && head.length > 0) onHead(head);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ANSWER_RESTART,
  tapFirstToken
});
//# sourceMappingURL=streamTaps.js.map
