const { httpError } = require('../utils/http');

// Fixed 5x5 risk matrix matching sample-data/assignment-b/risk-matrix.json
const SEVERITY_SCALE = [
  { level: 1, name: 'Negligible', description: 'Inconvenience or temporary discomfort; no treatment needed' },
  { level: 2, name: 'Minor', description: 'Temporary injury that needs minor treatment, e.g. a first-aid burn' },
  { level: 3, name: 'Serious', description: 'Injury needing professional medical treatment' },
  { level: 4, name: 'Critical', description: 'Permanent impairment or life-threatening injury' },
  { level: 5, name: 'Catastrophic', description: 'Death' },
];

const PROBABILITY_SCALE = [
  { level: 1, name: 'Improbable', description: 'Less than 1 in 1,000,000 uses' },
  { level: 2, name: 'Remote', description: '1 in 100,000 to 1 in 1,000,000 uses' },
  { level: 3, name: 'Occasional', description: '1 in 1,000 to 1 in 100,000 uses' },
  { level: 4, name: 'Probable', description: '1 in 10 to 1 in 1,000 uses' },
  { level: 5, name: 'Frequent', description: 'More than 1 in 10 uses' },
];

const MATRIX = [
  ['A', 'A', 'A', 'A', 'A'],
  ['A', 'A', 'A', 'N', 'N'],
  ['A', 'A', 'N', 'N', 'N'],
  ['A', 'N', 'N', 'N', 'N'],
  ['A', 'N', 'N', 'N', 'N'],
];

function validateScaleValue(value, label) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
    throw httpError(400, `${label} must be 1-5`);
  }
}

function scoreRisk(severity, probability) {
  validateScaleValue(severity, 'severity');
  validateScaleValue(probability, 'probability');
  const code = MATRIX[severity - 1][probability - 1];
  return {
    severity,
    probability,
    code,
    level: code === 'A' ? 'Acceptable' : 'Not acceptable',
  };
}

function evaluateHazardClosure(hazard, controls) {
  const reasons = [];

  if (!controls || controls.length === 0) {
    reasons.push('At least one risk control is required before closing');
  } else {
    const failed = controls.filter((c) => c.result === 'Fail');
    const unverified = controls.filter((c) => c.result !== 'Pass' && c.result !== 'Fail');
    if (failed.length > 0) {
      reasons.push('One or more risk controls failed verification');
    }
    if (unverified.length > 0) {
      reasons.push('All risk controls must be verified (Pass) before closing');
    }
  }

  if (hazard.residual_severity == null || hazard.residual_probability == null) {
    reasons.push('Residual severity and residual probability must be assessed before closing');
  } else {
    const residual = scoreRisk(hazard.residual_severity, hazard.residual_probability);
    if (residual.code !== 'A') {
      reasons.push('Residual risk must be Acceptable before closing');
    }
  }

  return { can_close: reasons.length === 0, reasons };
}

module.exports = {
  SEVERITY_SCALE,
  PROBABILITY_SCALE,
  MATRIX,
  scoreRisk,
  evaluateHazardClosure,
};
