const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const approved = 'LXY-🇯🇵日本高速02|BGP|CUCM';
const ordinary = 'LXY-🇸🇬新加坡高速01|BGP|CTCUCM';
const tag = 'TAG-🇸🇬 新加坡 03丨1x SG';
const input = [ordinary, approved, tag, 'UR-手选'].map(name => ({name, type:'ss', server:'example.invalid', port:443}));
for (const file of ['mainline.js', 'mainline.min.js']) {
    function render(args, withApproved = true) {
        const ctx = {$arguments:args}; vm.createContext(ctx);
        vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
        return ctx.main({proxies: input.filter(p => withApproved || p.name !== approved).map(p => ({...p}))});
    }
    for (const args of [{notagss:'true', browse:'tagss'}, {notagss:'true', process:'true'}]) {
        for (const withApproved of [false, true]) {
            const d = render(args, withApproved);
            const groups = Object.fromEntries(d['proxy-groups'].map(g=>[g.name,g]));
            assert.ok(d.proxies.every(p=>!p.name.startsWith('TAG-')));
            assert.ok(Object.keys(groups).every(n=>!n.startsWith('tagss')));
            assert.equal(groups['选择代理'].proxies[0], '故障转移');
            const safe = withApproved ? [approved] : ['REJECT'];
            for (const n of ['AI故障转移','Google故障转移']) assert.deepEqual([...groups[n].proxies], safe);
            for (const [n, fallback] of [['AI服务','AI故障转移'],['谷歌服务','Google故障转移']]) {
                assert.deepEqual([...groups[n].proxies], [fallback, ...safe, '住宅代理']);
                assert.ok(!groups[n].proxies.some(p=>p === ordinary || p === 'DIRECT'));
            }
            const valid = new Set([...d.proxies.map(p=>p.name),...Object.keys(groups),'DIRECT','REJECT','REJECT-DROP']);
            for (const g of Object.values(groups)) for (const p of g.proxies || []) assert.ok(valid.has(p),p);
        }
    }
    assert.ok(render({notagss:'false',browse:'tagss'}).proxies.some(p=>p.name.startsWith('TAG-')));
}
console.log('PASS: explicit TagSS outage removes TAG nodes/groups; account pools use approved backup or REJECT; arbitrary LXY and DIRECT excluded, residential manual only');
