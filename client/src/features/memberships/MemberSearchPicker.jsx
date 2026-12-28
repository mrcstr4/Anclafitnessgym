import { useState } from "react";
import { searchAdminMembers } from "./adminWalkInApi.js";

export default function MemberSearchPicker({ label, required = false, value, onChange }) {
  const [query, setQuery] = useState("");
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function search() {
    setError("");
    setLoading(true);
    try {
      const result = await searchAdminMembers(query.trim());
      setMembers(result.members);
    } catch (requestError) {
      setMembers([]);
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="member-picker">
      <label className="member-picker-label">{label}{required ? " *" : " (optional)"}</label>
      {value ? (
        <div className="member-picker-selected">
          <span><strong>{value.fullName}</strong><small>{value.email}</small></span>
          <button className="text-button" onClick={() => onChange(null)} type="button">Change</button>
        </div>
      ) : (
        <>
          <div className="member-picker-search">
            <input
              autoComplete="off"
              maxLength={100}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  search();
                }
              }}
              placeholder="Search by name or email"
              value={query}
            />
            <button className="button button-quiet" disabled={loading || query.trim().length < 2} onClick={search} type="button">
              {loading ? "Searching…" : "Find"}
            </button>
          </div>
          {error && <span className="plans-error" role="alert">{error}</span>}
          {members.length > 0 && (
            <div className="member-picker-results" role="listbox" aria-label="Matching member accounts">
              {members.map((member) => (
                <button
                  className="member-picker-option"
                  key={member.id}
                  onClick={() => { onChange(member); setMembers([]); }}
                  role="option"
                  type="button"
                >
                  <strong>{member.fullName}</strong><span>{member.email}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
