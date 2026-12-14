import '../estilos/stockResumen.css';

interface StockResumenProps {
  total: number;
  stockBajo: number;
  sinStock: number;
}

export default function StockResumen({ total, stockBajo, sinStock }: StockResumenProps) {
  const tarjetas = [
    { valor: total, texto: 'Productos', icono: '▣', clase: 'productos' },
    { valor: stockBajo, texto: 'Stock bajo', icono: '△', clase: 'warning' },
    { valor: sinStock, texto: 'Sin stock', icono: '×', clase: 'danger' },
  ];

  return (
    <section className="stock-resumen">
      {tarjetas.map((tarjeta) => (
        <article className="stock-resumen-card" key={tarjeta.texto}>
          <div className={`stock-resumen-icono stock-resumen-icono--${tarjeta.clase}`} aria-hidden="true">
            {tarjeta.icono}
          </div>
          <div className="stock-resumen-contenido">
            <strong>{tarjeta.valor}</strong>
            <span>{tarjeta.texto}</span>
          </div>
        </article>
      ))}
    </section>
  );
}
