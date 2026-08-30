# Security Checklist

For each changed input path, ask:

1. Can an attacker control this value?
2. Is it used in a privileged operation or interpreted by another system?
3. Is it validated, escaped, authorized, and bounded before use?
4. Could an error or log expose sensitive data?
