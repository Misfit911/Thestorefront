const fs=require('fs');
const p='components/commerce/views.tsx';
let s=fs.readFileSync(p,'utf8');
const old = `              {edit?.id === row.id ? (\r
                <form className="mt-3 grid gap-2" onSubmit={(event) => { event.preventDefault(); if (!edit) return; void mutate("update", { product: { ...edit.payload, name: edit.name, subtitle: edit.subtitle, priceKes: Number(edit.priceKes) } }, \`edit:\${row.id}\`); }}>\r
                  <input aria-invalid={note?.kind === "error"} className="h-11 rounded-lg border border-line bg-transparent px-3" aria-label="Name" value={edit.name} onChange={(event) => setEdit({ ...edit, name: event.target.value })} />\r
                  <input aria-invalid={note?.kind === "error"} className="h-11 rounded-lg border border-line bg-transparent px-3" aria-label="Subtitle" value={edit.subtitle} onChange={(event) => setEdit({ ...edit, subtitle: event.target.value })} />\r
                  <input aria-invalid={note?.kind === "error"} className="h-11 w-32 rounded-lg border border-line bg-transparent px-3" aria-label="Price" inputMode="decimal" value={edit.priceKes} onChange={(event) => setEdit({ ...edit, priceKes: event.target.value })} />\r
                  <button type="submit" className="h-11 w-fit rounded-full bg-ink px-4 text-[#07111f]">Publish</button>\r
                </form>\r
              ) : null}`;
const neu = `              {edit?.id === row.id ? (\r
                <form className="mt-3 grid gap-2" onSubmit={(event) => { event.preventDefault(); }}>\r
                  <input aria-invalid={note?.kind === "error"} className="h-11 rounded-lg border border-line bg-transparent px-3" aria-label="Name" value={edit.name} onChange={(event) => setEdit({ ...edit, name: event.target.value })} />\r
                  <input aria-invalid={note?.kind === "error"} className="h-11 rounded-lg border border-line bg-transparent px-3" aria-label="Subtitle" value={edit.subtitle} onChange={(event) => setEdit({ ...edit, subtitle: event.target.value })} />\r
                  <input aria-invalid={note?.kind === "error"} className="h-11 w-32 rounded-lg border border-line bg-transparent px-3" aria-label="Price" inputMode="decimal" value={edit.priceKes} onChange={(event) => setEdit({ ...edit, priceKes: event.target.value })} />\r
                  <div className="flex flex-wrap gap-2">\r
                    {(["website","instagram","facebook","all"] as const).map((channel) => (\r
                      <button key={channel} type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => { if (!edit) return; void mutate("publish", { product: { ...edit.payload, name: edit.name, subtitle: edit.subtitle, priceKes: Number(edit.priceKes) }, channel }, \`publish:\${row.id}:\${channel}\`); }}>\r
                        {channel === "all" ? "Publish all" : \`Publish \${channel === "website" ? "shop" : channel}\`}\r
                      </button>\r
                    ))}\r
                  </div>\r
                </form>\r
              ) : null}`;
if(!s.includes(old)){ console.error('NOT FOUND'); process.exit(2); }
fs.writeFileSync(p, s.replace(old, neu));
console.log('ok');