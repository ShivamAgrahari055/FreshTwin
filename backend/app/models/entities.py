from datetime import datetime, timezone, date
from uuid import uuid4
from sqlalchemy import String, Float, DateTime, Date, ForeignKey, JSON, Boolean, Index, CheckConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database.session import Base


def now():
    return datetime.now(timezone.utc)


def uid():
    return str(uuid4())


class CommodityParameter(Base):
    __tablename__ = "commodity_parameters"
    commodity: Mapped[str] = mapped_column(String(40), primary_key=True)
    parameters: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class StorageFacility(Base):
    __tablename__ = "facilities"
    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    batches: Mapped[list["AgriculturalBatch"]] = relationship(back_populates="facility")


class AgriculturalBatch(Base):
    __tablename__ = "batches"
    __table_args__ = (CheckConstraint("weight_kg > 0", name="positive_weight"),)
    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    commodity: Mapped[str] = mapped_column(ForeignKey("commodity_parameters.commodity"), index=True)
    variety: Mapped[str] = mapped_column(String(100))
    origin: Mapped[str] = mapped_column(String(150))
    weight_kg: Mapped[float] = mapped_column(Float)
    harvest_date: Mapped[date] = mapped_column(Date)
    initial_temperature_c: Mapped[float] = mapped_column(Float)
    storage_temperature_c: Mapped[float] = mapped_column(Float)
    relative_humidity: Mapped[float] = mapped_column(Float)
    storage_duration_hours: Mapped[float] = mapped_column(Float)
    initial_quality: Mapped[float] = mapped_column(Float)
    facility_id: Mapped[str] = mapped_column(ForeignKey("facilities.id"), index=True)
    status: Mapped[str] = mapped_column(String(30), default="stored", index=True)
    delivery_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    destination: Mapped[str] = mapped_column(String(60), default="Lucknow")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
    facility: Mapped[StorageFacility] = relationship(back_populates="batches")
    simulations: Mapped[list["SimulationRun"]] = relationship(back_populates="batch", cascade="all, delete-orphan")
    predictions: Mapped[list["PredictionResult"]] = relationship(cascade="all, delete-orphan")
    optimizations: Mapped[list["OptimizationRun"]] = relationship(cascade="all, delete-orphan")


class SimulationRun(Base):
    __tablename__ = "simulation_runs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    batch_id: Mapped[str] = mapped_column(ForeignKey("batches.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    config: Mapped[dict] = mapped_column(JSON)
    summary: Mapped[dict] = mapped_column(JSON)
    batch: Mapped[AgriculturalBatch] = relationship(back_populates="simulations")
    readings: Mapped[list["SimulatedSensorReading"]] = relationship(cascade="all, delete-orphan", order_by="SimulatedSensorReading.elapsed_hours")
    alerts: Mapped[list["AnomalyAlert"]] = relationship(cascade="all, delete-orphan")


class SimulatedSensorReading(Base):
    __tablename__ = "sensor_readings"
    __table_args__ = (Index("ix_reading_run_time", "simulation_id", "elapsed_hours", unique=True),)
    id: Mapped[int] = mapped_column(primary_key=True)
    simulation_id: Mapped[str] = mapped_column(ForeignKey("simulation_runs.id", ondelete="CASCADE"))
    elapsed_hours: Mapped[float] = mapped_column(Float)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ambient_temperature_c: Mapped[float] = mapped_column(Float)
    product_temperature_c: Mapped[float] = mapped_column(Float)
    relative_humidity: Mapped[float] = mapped_column(Float)
    quality_index: Mapped[float] = mapped_column(Float)
    degradation_rate_per_hour: Mapped[float] = mapped_column(Float)
    cumulative_degradation: Mapped[float] = mapped_column(Float)
    cumulative_energy_kwh: Mapped[float] = mapped_column(Float)
    power_kw: Mapped[float] = mapped_column(Float)


class PredictionResult(Base):
    __tablename__ = "predictions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    batch_id: Mapped[str] = mapped_column(ForeignKey("batches.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    result: Mapped[dict] = mapped_column(JSON)


class AnomalyAlert(Base):
    __tablename__ = "alerts"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    batch_id: Mapped[str] = mapped_column(String(50), index=True)
    simulation_id: Mapped[str] = mapped_column(ForeignKey("simulation_runs.id", ondelete="CASCADE"), index=True)
    severity: Mapped[str] = mapped_column(String(20))
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    parameter: Mapped[str] = mapped_column(String(80))
    observed_value: Mapped[float] = mapped_column(Float)
    expected_range: Mapped[str] = mapped_column(String(100))
    explanation: Mapped[str] = mapped_column(String(600))
    suggested_action: Mapped[str] = mapped_column(String(300))
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)


class OptimizationRun(Base):
    __tablename__ = "optimization_runs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    batch_id: Mapped[str] = mapped_column(ForeignKey("batches.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    result: Mapped[dict] = mapped_column(JSON)


class DispatchPlan(Base):
    __tablename__ = "dispatch_plans"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    result: Mapped[dict] = mapped_column(JSON)


class GovDataSnapshot(Base):
    __tablename__ = "gov_data_snapshots"
    __table_args__ = (Index("ix_gov_source_key", "source", "key"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    source: Mapped[str] = mapped_column(String(60), index=True)
    key: Mapped[str] = mapped_column(String(80), index=True)
    is_fallback: Mapped[bool] = mapped_column(Boolean, default=False)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    payload: Mapped[dict] = mapped_column(JSON)


class IoTTelemetry(Base):
    __tablename__ = "iot_telemetry"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    batch_id: Mapped[str] = mapped_column(ForeignKey("batches.id", ondelete="CASCADE"), index=True)
    device_id: Mapped[str] = mapped_column(String(60), index=True)
    is_virtual: Mapped[bool] = mapped_column(Boolean, default=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    ambient_temperature_c: Mapped[float] = mapped_column(Float)
    relative_humidity: Mapped[float] = mapped_column(Float)
    power_kw: Mapped[float] = mapped_column(Float)
    virtual_product_temperature_c: Mapped[float] = mapped_column(Float)
    virtual_quality_index: Mapped[float] = mapped_column(Float)
    alert_triggered: Mapped[str | None] = mapped_column(String(80), nullable=True)