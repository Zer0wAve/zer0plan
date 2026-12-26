const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const REMOVED = "TAG-🇭🇰 香港 01丨1x HK";
const RETAINED = "TAG-🇭🇰 香港 03丨1x HK";
const SG = "TAG-🇸🇬 新加坡 03丨1x SG";
const mk = (name) => ({ name, type: "ss", server: "203.0.113.10", port: 443 });

for (const file of ["mainline.js", "mainline.min.js"]) {
    const context = vm.createContext({ $arguments: { browse: "tagss" } });
    vm.runInContext(fs.readFileSync(file, "utf8"), context);
    const config = context.main({ proxies: [mk(REMOVED), mk(RETAINED), mk(SG)] });
    assert.ok(!config.proxies.some((node) => node.name === REMOVED), `${file}: removed node remains in proxies`);
    for (const group of config["proxy-groups"]) {
        assert.ok(!(group.proxies || []).includes(REMOVED), `${file}: ${group.name} retains removed node`);
    }
    assert.ok(config.proxies.some((node) => node.name === RETAINED), `${file}: retained Hong Kong node was removed`);
    const manual = config["proxy-groups"].find((group) => group.name === "tagss专线");
    assert.ok(manual && manual.proxies.includes(RETAINED), `${file}: retained Hong Kong node missing from manual pool`);
}
console.log("PASS: exact TAG Hong Kong 01 removed globally while other Hong Kong nodes remain");
