import assert from "node:assert/strict";
import test from "node:test";

import { criarRoteador } from "../../web/js/ui/roteador.js";

/** Uma vista de mentira: abre quando o teste mandar, e anota quando foi fechada. */
function vistas() {
  const abertas = new Map(); // rota -> {sinal, abrir(), falhar(e), desmontada}
  const abrir = (rota, sinal) =>
    new Promise((resolve, reject) => {
      const v = { sinal, desmontada: 0 };
      v.abrir = () => resolve({ desmontar: () => (v.desmontada += 1) });
      v.falhar = (e) => reject(e);
      abertas.set(rota, v);
    });
  return { abertas, abrir };
}

const tique = () => new Promise((r) => setTimeout(r, 0));

test("uma navegação nova não espera a vista que ainda está abrindo, que é fechada quando terminar", async () => {
  const { abertas, abrir } = vistas();
  const r = criarRoteador({ abrir });
  r.ir("revisao"); // a revisão lendo a fila: não abre logo
  await tique();
  assert.equal(r.abrindo, true);
  const central = r.ir("central"); // o "← Central"
  await tique();
  assert.ok(abertas.has("central"), "a central começa a abrir sem esperar a revisão");
  assert.equal(abertas.get("revisao").sinal.aborted, true, "o sinal da revisão é cancelado na hora");
  abertas.get("central").abrir();
  await central;
  assert.equal(r.abrindo, false);
  abertas.get("revisao").abrir(); // a revisão termina de abrir depois, já fora da página
  await tique();
  assert.equal(abertas.get("revisao").desmontada, 1);
  assert.equal(abertas.get("central").desmontada, 0);
  assert.equal(abertas.get("central").sinal.aborted, false);
});

test("a vista aberta é fechada (e o sinal dela cancelado) antes da seguinte abrir", async () => {
  const { abertas, abrir } = vistas();
  const r = criarRoteador({ abrir });
  const a = r.ir("central");
  abertas.get("central").abrir();
  await a;
  const b = r.ir("pontos");
  await tique();
  assert.equal(abertas.get("central").desmontada, 1);
  assert.equal(abertas.get("central").sinal.aborted, true);
  abertas.get("pontos").abrir();
  await b;
  assert.equal(abertas.get("pontos").desmontada, 0);
});

test("o erro da vista que vale aparece; o de uma abandonada, não", async () => {
  const { abertas, abrir } = vistas();
  const erros = [];
  const r = criarRoteador({ abrir, aoErro: (e) => erros.push(e.message) });
  const erroNoConsole = console.error;
  console.error = () => {};
  try {
    r.ir("revisao");
    await tique();
    const b = r.ir("central");
    await tique();
    abertas.get("revisao").falhar(new Error("da abandonada"));
    abertas.get("central").falhar(new Error("da que vale"));
    await b;
    await tique();
  } finally {
    console.error = erroNoConsole;
  }
  assert.deepEqual(erros, ["da que vale"]);
});

test("várias navegações seguidas: só a última fica, e todas as outras são fechadas", async () => {
  const { abertas, abrir } = vistas();
  const r = criarRoteador({ abrir });
  for (const rota of ["a", "b", "c"]) r.ir(rota);
  await tique();
  for (const rota of ["a", "b", "c"]) abertas.get(rota).abrir();
  await tique();
  await tique();
  assert.deepEqual(["a", "b", "c"].map((x) => abertas.get(x).desmontada), [1, 1, 0]);
  assert.equal(r.abrindo, false);
});
