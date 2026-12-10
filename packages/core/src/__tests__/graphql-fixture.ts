/** A schema that exercises lists, enums, inputs, interfaces, unions, cycles and defaults */
export const SDL = `
type Query {
  # Look up one user
  user(id: ID!): User
  users(ids: [ID!]!, role: Role, limit: Int = 10): [User!]!
  search(term: String!): [SearchResult!]!
  nodes(filter: Filter): [Node!]
  stats: Stats
  version: String!
}

type Mutation {
  createUser(input: CreateUserInput!): User!
  deleteUser(id: ID!): Boolean!
}

type User implements Node {
  id: ID!
  name: String!
  role: Role!
  posts(first: Int): [Post!]!
  friends(limit: Int!): [User!]!
}

type Post implements Node {
  id: ID!
  title: String!
  author: User!
  comments: [Comment!]!
}

type Comment {
  id: ID!
  body: String!
  post: Post!
  author: User!
  reactions: [Reaction!]!
}

type Reaction {
  kind: String!
}

type Stats {
  total: Int!
  updatedAt: DateTime
}

interface Node {
  id: ID!
}

union SearchResult = User | Post

scalar DateTime

enum Role {
  ADMIN
  USER
}

input Filter {
  role: Role
  names: [String!]
}

input CreateUserInput {
  name: String!
  role: Role = USER
  tags: [String!]
  address: AddressInput
}

input AddressInput {
  street: String!
  city: String
}
`;
