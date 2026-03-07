# CLAUDE.md – Coding Guidelines for This Nx Project

This document defines coding standards and conventions for contributors. Following these rules ensures clarity, maintainability, and consistency across the codebase.

---

## 1. General Principles
- **Readable first**: Prioritize readability over clever tricks.
- **Keep functions small**: Prefer short, single-purpose functions (<20–30 lines).
- **Descriptive names**: Use meaningful, descriptive names for files, variables, and functions.
- **Avoid duplication**: Extract reusable logic into shared utilities or Nx libs.
- **Fail fast**: Validate inputs and handle errors early.
- **Consistency beats originality**: Follow existing patterns in the codebase.
- **Just do it**: Don't ask for confirmation on straightforward tasks. If the user asks you to do something, do it without asking clarifying questions unless absolutely necessary.

---

## 2. Project Structure
- **Nx Libraries (`libs/`)**: Use feature-based or domain-driven libraries (e.g., `libs/database`, `libs/auth`).
- **Apps (`apps/`)**: Contain only app entry points and wiring; business logic goes into libraries.
- **File Naming**:
    - Use `camelCase` for TypeScript files (e.g., `itemService.ts`, `ItemModel.ts`).
    - Use `kebab-case` for directories (e.g., `libs/database/`, `apps/server/`).
    - Use `.spec.ts` for tests, `.e2e-spec.ts` for end-to-end tests.
    - Use `.d.ts` for type declarations.

---

## 3. TypeScript Conventions
- **Strict mode**: Always enable `strict` in `tsconfig.json`.
- **Always use types**: Use `type` for all type definitions; avoid `interface` in favor of `type`.
- **Explicit return types**: Always specify function return types in public APIs.
- **Prefer enums/literals**: Use string literal unions or `enum` instead of magic strings.
- **Avoid `any`**: Use `unknown` or generics; fall back to `any` only as a last resort.

---

## 4. Code Style
- **Formatting**: Use Prettier with project settings (2-space indentation, semicolons, single quotes).
- **Linting**: Run ESLint before committing; fix or justify warnings.
- **Imports**:
    - Use absolute imports (`@bismarck/...`) instead of relative paths when possible.
    - Group imports: external packages → internal libs → local files.
- **Comments**:
    - Write doc comments (`/** … */`) for exported functions, classes, and complex logic.
    - Don't comment obvious code – self-descriptive naming is preferred.

---

## 5. Functions & Classes
- **Single responsibility**: A function/class should do one thing well.
- **Pure functions**: Prefer pure functions without side effects.
- **Dependency injection**: Avoid hard-coding dependencies; inject them where appropriate.
- **Async/await**: Prefer async/await over raw promises or callbacks.
- **Arrow functions**: Always use arrow functions (`const fn = () => {}`) instead of function declarations. This applies to **all functions** including helper functions and internal utilities.
- **Module-level scope**: Define functions at module/global scope unless absolutely necessary to nest them. Avoid defining helper functions inside other functions.
    ```typescript
    // Good: Helper function at module scope
    const isValidEmail = (email: string): boolean => {
      return email.includes('@');
    };

    export const processUser = (user: User) => {
      if (isValidEmail(user.email)) { ... }
    };

    // Bad: Helper function nested inside another function
    export const processUser = (user: User) => {
      const isValidEmail = (email: string): boolean => {
        return email.includes('@');
      };
      if (isValidEmail(user.email)) { ... }
    };
    ```
- **Named exports**: Always use named exports at definition time, not separate export statements:
    ```typescript
    // Good: Named export at definition
    export const handleCallback = async (code: string): Promise<void> => {
      // ...
    };

    // Bad: Separate export statement
    const handleCallback = async (code: string): Promise<void> => {
      // ...
    };
    export { handleCallback };
    ```

---

## 6. Error Handling
- **Never swallow errors silently**.
- **Use custom error classes** for domain-specific cases.
- **Centralize error handling** in middleware or utility layers.

---

## 7. Testing
- **Don't add tests unless explicitly asked**: Unless the user specifically requests test coverage, do not write unit tests or test files when implementing features.
- **Unit tests**: When requested, every feature must include tests with meaningful coverage.
- **Test names**: Use descriptive test names (`it('should return user when id is valid')`).
- **Mocks/Stubs**: Use Jest mocks or libraries to isolate dependencies.
- **CI Enforcement**: All tests must pass before merging to main.

---

## 8. Git & Collaboration
- **Branching**: Use `feature/*`, `fix/*`, or `chore/*` prefixes.
- **Commits**: Follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `refactor:`).
- **Pull Requests**:
    - Keep PRs small and focused.
    - Include description and context.
    - Ensure lint/tests pass before requesting review.
- **Commit and push**: When asked to commit and push, just do it without asking for confirmation. Don't run verification commands like `git status` or `git diff` before committing - just add, commit, and push.

---

## 9. Tooling
- **Nx Generators**: Always use Nx generators for creating libs/apps/components.
- **Creating a new library**: Use the following command (no ESLint, no Jest):
    ```bash
    nx g @nx/node:library --name=libs/<library-name> --importPath=@bismarck/<library-name> --buildable=false
    ```
- **CI/CD**: Ensure builds, lint, and tests run on every PR.
- **Pre-commit hooks**: Use Husky or similar to enforce lint and test checks locally.

---

## 10. Documentation
- Keep README files in each lib/app with purpose and usage.
- Update this file (`CLAUDE.md`) when conventions change.
- Provide examples in docs when introducing new patterns.
