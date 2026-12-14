interface AdminMetricCardProps {
  titulo: string;
  valor: string;
  detalle: string;
  icono: string;
}

export default function AdminMetricCard({ titulo, valor, detalle, icono }: AdminMetricCardProps) {
  return (
    <article className="admin-metric-card">
      <div className="admin-metric-card__header">
        <span>{titulo}</span>
        <div className="admin-metric-card__icon">
          <img src={icono} alt="" />
        </div>
      </div>
      <strong className="admin-metric-card__value">{valor}</strong>
      <p className="admin-metric-card__detail">{detalle}</p>
    </article>
  );
}
