from dataclasses import dataclass, field

import numpy as np


@dataclass
class QCModel:
    """A fitted detector plus the decision threshold chosen on training data."""

    kind: str                      # "isolation_forest" or "random_forest"
    estimator: object
    threshold: float
    feature_names: list[str]
    meta: dict = field(default_factory=dict)

    def score(self, X: np.ndarray) -> np.ndarray:
        """Higher means more likely to be a sensor fault."""
        if self.kind == "isolation_forest":
            return -self.estimator.score_samples(X)
        return self.estimator.predict_proba(X)[:, 1]

    def predict(self, X: np.ndarray) -> np.ndarray:
        return (self.score(X) >= self.threshold).astype(int)
