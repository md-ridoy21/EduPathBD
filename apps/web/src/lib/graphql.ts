// apps/web/src/lib/graphql.ts
// GraphQL ক্লায়েন্ট হেল্পার। সার্ভারের /graphql এন্ডপয়েন্টে (Apollo Server) কথা বলে।
// vite.config.ts-এ "/graphql" proxy আগে থেকেই আছে, তাই আলাদা সেটআপ লাগবে না।

import { API_URL } from "./api";

type GraphQLError = { message: string };
type GraphQLResponse<T> = { data?: T; errors?: GraphQLError[] };

/** যেকোনো GraphQL query/mutation পাঠানোর সাধারণ ফাংশন */
export async function graphqlRequest<T>(
  query: string,
  variables?: Record<string, unknown>
): Promise<T> {
  const response = await fetch(`${API_URL}/graphql`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables })
  });

  if (!response.ok) {
    throw new Error(`GraphQL request failed (${response.status})`);
  }

  const payload = (await response.json()) as GraphQLResponse<T>;

  // GraphQL-এ HTTP 200 হলেও ভেতরে errors থাকতে পারে, তাই আলাদা চেক
  if (payload.errors?.length) {
    throw new Error(payload.errors[0].message);
  }
  if (!payload.data) {
    throw new Error("GraphQL returned no data");
  }
  return payload.data;
}

/** সার্ভারের schema (typeDefs.Institution) অনুযায়ী ঠিক এই ৫টা ফিল্ড */
export type GqlInstitution = {
  id: string;
  name: string;
  type: string;
  district: string;
  verified: boolean;
};

const INSTITUTIONS_QUERY = `
  query Institutions($search: String, $district: String) {
    institutions(search: $search, district: $district) {
      id
      name
      type
      district
      verified
    }
  }
`;

/** প্রতিষ্ঠানের তালিকা (সার্ভারে সর্বোচ্চ ২০টা, limit: 20 হার্ডকোড করা) */
export async function listInstitutionsGql(
  args: { search?: string; district?: string } = {}
): Promise<GqlInstitution[]> {
  const data = await graphqlRequest<{ institutions: GqlInstitution[] }>(
    INSTITUTIONS_QUERY,
    { search: args.search || undefined, district: args.district || undefined }
  );
  return data.institutions;
}
