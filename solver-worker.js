importScripts('vendor/highs.js');

self.onmessage = async (event) => {
  try {
    const highs = await Module({ locateFile: (file) => new URL(`vendor/${file}`, self.location.href).href });
    const result = highs.solve(event.data.lp, { time_limit: event.data.timeLimit, output_flag: false });
    const primal = {};
    for (const [name, column] of Object.entries(result.Columns || {})) {
      if (column.Primal > 0.5) primal[name] = column.Primal;
    }
    self.postMessage({ ok: true, status: result.Status, primal });
  } catch (error) {
    self.postMessage({ ok: false, error: String((error && error.message) || error) });
  }
};
