import { describe, expect, it } from 'vitest';

import { calcularImporte, formatearCantidad, formatearDinero } from '../src/shared/dinero';

const sinEspacios = (texto: string) => texto.replace(/\s/g, ' ');

describe('importes en centavos', () => {
  it('multiplica precio por cantidad en milésimas', () => {
    expect(calcularImporte(180000, 2000)).toBe(360000); // 2 × $1.800
    expect(calcularImporte(1250000, 250)).toBe(312500); // 250 g a $12.500 el kilo
  });

  it('redondea al centavo', () => {
    expect(calcularImporte(999, 333)).toBe(333); // 332,667 → 333
    expect(calcularImporte(100, 5)).toBe(1); // 0,5 → 1
  });

  it('no acumula errores de coma flotante', () => {
    let total = 0;
    for (let i = 0; i < 1000; i++) total += calcularImporte(10, 1000);
    expect(total).toBe(10000);
  });

  it('rechaza valores no enteros', () => {
    expect(() => calcularImporte(10.5, 1000)).toThrow(RangeError);
    expect(() => calcularImporte(100, 0.5)).toThrow(RangeError);
  });
});

describe('formatos', () => {
  it('muestra pesos argentinos sin centavos si no hacen falta', () => {
    expect(sinEspacios(formatearDinero(180000))).toBe('$ 1.800');
    expect(sinEspacios(formatearDinero(180050))).toBe('$ 1.800,50');
    expect(sinEspacios(formatearDinero(0))).toBe('$ 0');
  });

  it('muestra cantidades por unidad y por kilo', () => {
    expect(formatearCantidad(12000, 'UNIDAD')).toBe('12');
    expect(formatearCantidad(1250, 'KG')).toBe('1,25 kg');
    expect(formatearCantidad(250, 'KG')).toBe('0,25 kg');
  });
});
