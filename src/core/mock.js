'use strict';
const { toObject } = require('./jsonConvert');

const FIRST = ['Ahmed', 'Sara', 'Omar', 'Lina', 'John', 'Emma', 'Carlos', 'Mei', 'Ivan', 'Aisha', 'Lucas', 'Yuki'];
const LAST = ['Hassan', 'Ali', 'Smith', 'Garcia', 'Chen', 'Petrov', 'Silva', 'Tanaka', 'Muller', 'Dubois'];
const CITY = ['Riyadh', 'Cairo', 'London', 'Madrid', 'Tokyo', 'Berlin', 'Paris', 'Toronto', 'Dubai'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const int = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

const FIELDS = {
  id: (i) => i + 1,
  name: () => `${pick(FIRST)} ${pick(LAST)}`,
  email: (i) => `${pick(FIRST)}.${pick(LAST)}${i + 1}@example.com`.toLowerCase(),
  age: () => int(18, 70),
  city: () => pick(CITY),
  phone: () => `+1-555-01${String(int(0, 99)).padStart(2, '0')}`,
  date: () => new Date(Date.UTC(2020, 0, 1) + int(0, 2190) * 864e5).toISOString().slice(0, 10),
  price: () => int(100, 99999) / 100,
  active: () => Math.random() < 0.5,
  uuid: () => require('crypto').randomUUID(),
};

function generate(count, fields) {
  const n = Math.min(Math.max(Math.floor(count) || 1, 1), 10000);
  const rows = Array.from({ length: n }, (_, i) => Object.fromEntries(fields.map((f) => [f, FIELDS[f](i)])));
  return toObject(JSON.stringify(rows), 'mockData');
}

module.exports = { generate, fields: Object.keys(FIELDS) };
