from backend.ml_models import get_training_metrics, predict_with_all_models


def test_training_metrics_show_80_20_split_and_five_models():
    metrics = get_training_metrics()
    assert metrics["split"]["train_percent"] == 80
    assert metrics["split"]["test_percent"] == 20
    assert metrics["split"]["train_rows"] == 800
    assert metrics["split"]["test_rows"] == 200
    assert len(metrics["models"]) == 5


def test_all_models_return_a_prediction():
    result = predict_with_all_models({
        "Temperature (°C)": 82.5,
        "Vibration (mm/s)": 2.4,
        "Pressure (bar)": 7.8,
    })
    assert len(result["models"]) == 5
    assert result["majority_vote_class"] in (0, 1, 2)
    assert result["total_models"] == 5
