const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const proxies = ["LXY-🇬🇧英国伦敦02|流媒体|0.1x", "TAG-🇸🇬新加坡03丨1x 测试"].map((name) => ({
    name,
    type: "ss",
    server: "203.0.113.9",
    port: 443,
}));

for (const file of ["mainline.js", "mainline.min.js"]) {
    for (const args of [{}, { process: "true", browse: "tagss" }]) {
        const main = vm.runInNewContext(
            `(function(){${fs.readFileSync(file, "utf8")}\nreturn main;})()`,
            { $arguments: args }
        );
        const out = main({ proxies: proxies.map((node) => ({ ...node })) });
        for (const group of out["proxy-groups"]) {
            assert.notEqual(group.name, "Discord", `${file}: 仍生成 Discord 独立组`);
            assert.ok(!group.proxies?.includes("Discord"), `${file}: ${group.name} 引用旧组`);
        }
        assert.ok(!out.rules.some((rule) => rule.split(",").includes("Discord")));
        const route = out.rules.indexOf("GEOSITE,discord,选择代理");
        assert.ok(route >= 0, `${file}: Discord 没有走通用选择代理`);
        for (const provider of [
            "StaticResources",
            "CDNResources",
            "AdditionalCDNResources",
            "GFWList",
        ]) {
            assert.ok(
                route < out.rules.findIndex((rule) => rule.startsWith(`RULE-SET,${provider},`))
            );
        }
    }
}

console.log("PASS: Discord 无独立组或残留引用，流量归入选择代理");
