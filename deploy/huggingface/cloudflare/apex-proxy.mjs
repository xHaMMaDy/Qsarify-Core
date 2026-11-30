const upstreams = new Map([
  ["ezzeldinnegm.com", "xhammady-ezzeldinnegm.static.hf.space"],
  ["amralhfnawy.com", "xhammady-amralhfnawy.static.hf.space"],
  ["thehammadgroup.com", "xhammady-thehammadgroup.static.hf.space"],
  ["ibrahim-hammad.com", "xhammady-ibrahim-hammad.static.hf.space"],
  ["bioscouter.com", "xhammady-bioscouter.hf.space"],
  ["lab2logic.cfd", "xhammady-lab2logic.hf.space"],
  ["qsarify.com", "xhammady-qsarify.hf.space"],
]);

function mapOrigin(value, from, to) {
  if (value === from || value?.startsWith(from + "/")) {
    return to + value.slice(from.length);
  }
  return value;
}

export default {
  async fetch(request, env) {
    const clientUrl = new URL(request.url);
    const upstream = upstreams.get(clientUrl.hostname);
    if (!upstream) {
      return new Response("Unknown host", { status: 404 });
    }
    if (clientUrl.protocol !== "https:") {
      clientUrl.protocol = "https:";
      return Response.redirect(clientUrl.href, 308);
    }
    const target = new URL(clientUrl);
    target.hostname = upstream;
    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.delete("x-hf-apex-token");
    headers.delete("x-forwarded-host");
    headers.delete("x-forwarded-proto");
    for (const name of ["origin", "referer"]) {
      const value = mapOrigin(headers.get(name), clientUrl.origin, target.origin);
      if (value) headers.set(name, value);
    }
    if (clientUrl.hostname === "qsarify.com" && env.QSARIFY_APEX_PROXY_TOKEN) {
      headers.set("x-hf-apex-token", env.QSARIFY_APEX_PROXY_TOKEN);
    }
    const response = await fetch(target, {
      method: request.method,
      headers,
      body: request.body,
      redirect: "manual",
      cf: { cacheEverything: false },
    });
    const outgoing = new Headers(response.headers);
    for (const name of ["location", "x-action-redirect", "x-nextjs-redirect", "access-control-allow-origin"]) {
      const value = mapOrigin(
        mapOrigin(outgoing.get(name), target.origin, clientUrl.origin),
        "https://www." + clientUrl.hostname,
        clientUrl.origin,
      );
      if (value) outgoing.set(name, value);
    }
    outgoing.set("x-hf-apex-proxy", "cloudflare");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: outgoing,
    });
  },
};
