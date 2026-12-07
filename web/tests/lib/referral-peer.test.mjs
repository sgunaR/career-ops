import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isGoodReferralPeer,
  countGoodPeersForCompany,
  REFERRAL_PEERS_PER_COMPANY,
  titleIndicatesOtherEmployer,
} from "../../src/lib/referral-peer.mjs";

describe("referral-peer.mjs", () => {
  it("rejects founders and accepts mid engineers", () => {
    assert.equal(isGoodReferralPeer("Nilakanta Mallick", "Founder & CEO @ base14"), false);
    assert.equal(isGoodReferralPeer("Jane Doe", "Senior Software Engineer"), true);
    assert.equal(isGoodReferralPeer("Bob", "DevOps Engineer at Acme"), true);
  });

  it("drops titles that name a different employer", () => {
    assert.equal(titleIndicatesOtherEmployer("SDE @ Amazon", "CirclePe"), true);
    assert.equal(titleIndicatesOtherEmployer("Engineer at base14", "base14"), false);
  });

  it("counts good peers per company", () => {
    const rows = [
      { company: "Acme", name: "A", title: "Software Engineer", status: "pending" },
      { company: "Acme", name: "B", title: "CEO", status: "pending" },
      { company: "Acme", name: "C", title: "Senior Developer", status: "pending" },
    ];
    assert.equal(countGoodPeersForCompany(rows, "Acme"), 2);
    assert.equal(REFERRAL_PEERS_PER_COMPANY, 3);
  });
});