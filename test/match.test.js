import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUnits, matchesSize, rank } from '../src/match.js';

test('parseUnits', () => {
  assert.equal(parseUnits('Pañales Pampers Deluxe Protection G X 72 Unidades Grande (g)'), 72);
  assert.equal(parseUnits('Pampers DELUXE PROTECTION XXG 54'), null);
  assert.equal(parseUnits('Pañales Pampers Deluxe Protection Talle M 52 Un'), 52);
  assert.equal(parseUnits('Pañales Pampers Deluxe Protection XG x 74 un'), 74);
  assert.equal(parseUnits('Pañales Pampers Deluxe Protection Talle G 44 Ud.'), 44);
});

test('matchesSize no confunde G con XG/XXG', () => {
  assert.ok(matchesSize('Pampers Deluxe Talle G x 72', 'G'));
  assert.ok(!matchesSize('Pampers Deluxe Talle XG x 74', 'G'));
  assert.ok(!matchesSize('Pampers Deluxe XXG 54', 'XG'));
  assert.ok(matchesSize('Pampers Deluxe XXG 54', 'XXG'));
  assert.ok(!matchesSize('Pampers Deluxe Extra Grande (xg)', 'G'));
  assert.ok(matchesSize('Pañales Pampers Deluxe Grande (g) 72 un', 'G'));
});

test('rank ordena por precio por unidad', () => {
  const r = rank(
    [
      { store: 'A', title: 'Pampers Deluxe XG x 74 un', price: 40000 },
      { store: 'B', title: 'Pampers Deluxe XG x 52 un', price: 26000 },
      { store: 'C', title: 'Pampers Deluxe XXG x 52 un', price: 1000 },
      { store: 'D', title: 'Huggies XG x 74 un', price: 100 },
    ],
    { keywords: 'pampers deluxe', size: 'XG' },
  );
  assert.deepEqual(r.map((o) => o.store), ['B', 'A']);
});

test('combos: suma pañales, ignora extras y pesos', () => {
  assert.equal(parseUnits('Combo Pampers Deluxe Protection G x 110u + Premium Care XG x 96u'), 206);
  assert.equal(parseUnits('Combo Pañales Pampers Deluxe G x 110u + Algodón precortado + Óleo calcáreo'), 110);
  assert.equal(parseUnits('Promo 2 Pampers Deluxe G x 72 + Toallitas x48 De Regalo'), 144);
  assert.ok(!matchesSize('Combo Pampers Deluxe XG x 96u + Algodón precortado 100g + Óleo 500ml', 'G'));
});

test('rank excluye combos que mezclan talles', () => {
  const titles = [
    'Combo Pampers Deluxe G x 110u + Premium Care XG x 96u',
    'Combo Pampers Deluxe M x 72u + G x 72u',
    'Combo Pampers Deluxe G x 72u + G x 72u',
    'Combo Pampers Deluxe XXG (Extra Extra Grande) x 54u + Óleo',
  ];
  const offers = titles.map((title, i) => ({ title, price: 1, url: String(i) }));
  const urls = (size) => rank(offers, { keywords: 'pampers deluxe', size }).map((o) => o.url);
  assert.deepEqual(urls('G'), ['2']);
  assert.deepEqual(urls('XXG'), ['3']);
});

test('rank descarta precios de lista imposibles', () => {
  const [o] = rank(
    [{ store: 'Jumbo', title: 'Pañales Pampers Deluxe G x 72 un', price: 70310, listPrice: 5810744, url: 'a' }],
    { keywords: 'pampers deluxe', size: 'G' },
  );
  assert.equal(o.listPrice, null);
});

test('títulos reales de Bebelli', () => {
  assert.equal(parseUnits('Combo 4 Pañales Pampers Premium Deluxe Protection Pequeño P 36u'), 144);
  assert.equal(parseUnits('Pañales Pampers Premium Care XXXG (Extra Extra Extra Grande) x82 Unidades +19 KG'), 82);
  assert.ok(!matchesSize('Pañales Pampers Premium Care XXXG x 50 unidades', 'G'));
  const r = rank(
    [
      { store: 'Bebelli', title: 'Pañales Pampers Premium Care Pants G 36 U', price: 1, url: 'a' },
      { store: 'Bebelli', title: 'Pañales Pampers Premium Care G x 72 Unidades', price: 50000, url: 'b' },
      { store: 'Farmacity', title: 'Pañales Pampers Deluxe Protection Pack Ahorro - G 80 un', price: 52000, url: 'c' },
      { store: 'X', title: 'Pañales Pampers Baby Dry G 72 Unidades', price: 1, url: 'd' },
    ],
    { keywords: 'pampers deluxe|pampers premium care', exclude: 'pants,toallitas', size: 'G' },
  );
  assert.deepEqual(r.map((o) => o.url), ['c', 'b']);
});
