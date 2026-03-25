import { ApiError } from "../lib/errors";
import {
  activatePolicyVersion,
  createPolicy,
  createPolicyVersion,
  listPolicies,
} from "../repositories/policies-repository";

export async function listPolicyInventory(orgId?: string) {
  return listPolicies(orgId);
}

export async function createPolicyRecord(input: { orgId: string; name: string }) {
  return createPolicy(input);
}

export async function createPolicyVersionRecord(input: { policyId: string; rego: string }) {
  const version = await createPolicyVersion(input);
  if (!version) {
    throw new ApiError(404, "POLICY_NOT_FOUND", "The requested policy was not found.");
  }

  return version;
}

export async function activatePolicyVersionRecord(input: { policyId: string; versionId: string }) {
  const policy = await activatePolicyVersion(input);
  if (!policy) {
    throw new ApiError(404, "POLICY_VERSION_NOT_FOUND", "The requested policy version was not found.");
  }

  return policy;
}
