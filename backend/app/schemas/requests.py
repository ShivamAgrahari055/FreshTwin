from datetime import date, datetime, timezone
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator, field_validator

Commodity = Literal["mango", "banana", "tomato", "potato"]
Destination = Literal["Lucknow", "Kanpur", "Sitapur", "Barabanki", "Ayodhya"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class BatchInput(StrictModel):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,50}$")
    commodity: Commodity
    variety: str = Field(min_length=1, max_length=100)
    origin: str = Field(min_length=1, max_length=150)
    weight_kg: float = Field(gt=0, le=100000, allow_inf_nan=False)
    harvest_date: date
    initial_temperature_c: float = Field(ge=-5, le=60, allow_inf_nan=False)
    storage_temperature_c: float = Field(ge=-5, le=45, allow_inf_nan=False)
    relative_humidity: float = Field(ge=0, le=100, allow_inf_nan=False)
    storage_duration_hours: float = Field(default=24, gt=0, le=720)
    initial_quality: float = Field(default=100, gt=0, le=100)
    facility_id: str = Field(min_length=1, max_length=50)
    status: Literal["stored", "in_transit", "delivered"] = "stored"
    delivery_deadline: datetime | None = None
    destination: Destination = "Lucknow"

    @field_validator("harvest_date")
    @classmethod
    def no_future_harvest(cls, value):
        if value > datetime.now(timezone.utc).date():
            raise ValueError("Harvest date cannot be in the future")
        return value

    @field_validator("delivery_deadline")
    @classmethod
    def timezone_required(cls, value):
        if value and value.tzinfo is None:
            raise ValueError("Delivery deadline must include a timezone")
        return value


class SimulationInput(StrictModel):
    batch_id: str = Field(min_length=1, max_length=50)
    scenario: Literal["normal", "spike", "failure", "humidity"] = "normal"
    duration_hours: float = Field(default=48, ge=1, le=720, allow_inf_nan=False)
    interval_minutes: float = Field(default=30, ge=1, le=120, allow_inf_nan=False)
    temperature_c: float | None = Field(default=None, ge=-5, le=45, allow_inf_nan=False)
    outside_temperature_c: float = Field(default=32, ge=0, le=55, allow_inf_nan=False)
    humidity: float | None = Field(default=None, ge=0, le=100, allow_inf_nan=False)
    initial_temperature_c: float | None = Field(default=None, ge=-5, le=60, allow_inf_nan=False)
    cooling_coefficient: float = Field(default=12, ge=1, le=60, allow_inf_nan=False)
    mass_kg: float | None = Field(default=None, gt=0, le=100000, allow_inf_nan=False)
    severity: float = Field(default=0.7, ge=0, le=1, allow_inf_nan=False)
    seed: int = Field(default=42, ge=0, le=2147483647)
    purpose: Literal["operational", "what_if"] = "operational"
    use_gov_weather: bool = False

    @model_validator(mode="after")
    def limit_readings(self):
        if self.duration_hours * 60 / self.interval_minutes > 2000:
            raise ValueError("Maximum 2,000 intervals; increase the sampling interval")
        return self


class BatchReference(StrictModel):
    batch_id: str = Field(min_length=1, max_length=50)


class OptimizationInput(BatchReference):
    duration_hours: float = Field(default=48, ge=1, le=168)
    tariff_inr_per_kwh: float = Field(default=8, gt=0, le=100)
    quality_weight: float = Field(default=0.7, ge=0.1, le=0.95)
    minimum_quality: float = Field(default=50, ge=10, le=95)


class ChatInput(StrictModel):
    message: str = Field(min_length=1, max_length=1500)
    language: Literal["hi", "en"] = "hi"
    batch_id: str | None = Field(default=None, max_length=50)


class CalibrationInput(StrictModel):
    temperature_c: float = Field(ge=0, le=40)
    elapsed_hours: float = Field(gt=0, le=2000)
    initial_quality: float = Field(gt=0, le=100)
    final_quality: float = Field(gt=0, le=100)
    source: str = Field(min_length=10, max_length=300)

    @model_validator(mode="after")
    def decreasing(self):
        if self.final_quality >= self.initial_quality:
            raise ValueError("Reference quality must decrease for first-order calibration")
        return self


class SituationInput(StrictModel):
    commodity: Commodity = "mango"
    variety: str = Field(default="Dasheri", min_length=1, max_length=100)
    weight_kg: float = Field(default=800, gt=0, le=100000, allow_inf_nan=False)
    initial_temperature_c: float = Field(default=30, ge=-5, le=60, allow_inf_nan=False)
    storage_temperature_c: float = Field(default=12.5, ge=-5, le=45, allow_inf_nan=False)
    relative_humidity: float = Field(default=88, ge=0, le=100, allow_inf_nan=False)
    initial_quality: float = Field(default=98, gt=0, le=100, allow_inf_nan=False)
    cooling_coefficient: float = Field(default=12, ge=1, le=60, allow_inf_nan=False)
    outside_temperature_c: float = Field(default=34, ge=0, le=55, allow_inf_nan=False)
    destination: Destination = "Lucknow"
    horizon_hours: float = Field(default=120, ge=12, le=720, allow_inf_nan=False)
    use_gov_weather: bool = True
    storage_rent_inr_per_day: float = Field(default=150, ge=0, le=50000, allow_inf_nan=False)


class IoTTelemetryInput(StrictModel):
    batch_id: str = Field(min_length=1, max_length=50)
    device_id: str = Field(default="VIRT-ESP32-MAL-01", min_length=1, max_length=60)
    ambient_temperature_c: float = Field(ge=-10, le=60, allow_inf_nan=False)
    relative_humidity: float = Field(ge=0, le=100, allow_inf_nan=False)
    power_kw: float = Field(default=0.8, ge=0, le=500, allow_inf_nan=False)
    step_hours: float = Field(default=0.5, gt=0, le=24, allow_inf_nan=False)
    is_virtual: bool = True


class VirtualTickInput(StrictModel):
    batch_id: str = Field(min_length=1, max_length=50)
    device_id: str = Field(default="VIRT-ESP32-MAL-01", min_length=1, max_length=60)
    fault_mode: Literal["normal", "door_spike", "compressor_fault"] = "normal"
    step_hours: float = Field(default=0.5, gt=0, le=24, allow_inf_nan=False)