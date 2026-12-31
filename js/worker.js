importScripts("planner.js", "engine.js");
onmessage = async e => {
  const { id, fn, args } = e.data;
  try { postMessage({ id, ok: fn === "init" ? await Engine.init(args[0], p => postMessage({ progress: p })) : await Engine[fn](...args) }); }
  catch (err) { postMessage({ id, err: String(err) }); }
};
