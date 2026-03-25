package airlock.authz

default decision = {"decision": "block", "reasons": ["no_matching_rule"]}

read_only_step(step) if {
  startswith(step.kind, "gmail.search_")
}

read_only_step(step) if {
  startswith(step.kind, "gmail.get_")
}

read_only_step(step) if {
  startswith(step.kind, "gcal.list_")
}

read_only_step(step) if {
  startswith(step.kind, "gcal.get_")
}

read_only_step(step) if {
  step.kind == "browser.navigate" or step.kind == "browser.extract" or step.kind == "browser.capture"
}

all_read_only if {
  every step in input.steps {
    read_only_step(step)
  }
}

decision = {"decision": "allow", "reasons": ["read_only_low_risk"]} if {
  input.plan.risk_score < 30
  all_read_only
}

decision = {"decision": "block", "reasons": ["browser_domain_not_allowed"]} if {
  some step in input.steps
  startswith(step.kind, "browser.")
  not step.domain_allowed
}

decision = {"decision": "require_approval", "reasons": ["mutating_action"]} if {
  some step in input.steps
  not read_only_step(step)
}
