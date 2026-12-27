# Live answer pairs for review (lab-only, never committed)

Same easy items, rep 1; B0 = today's instruction, T = answer-first wording.

## RE17
Question: What is the difference between git merge and git rebase?

B0 (41w, restates=true): Git merge combines history by creating a new commit that incorporates changes from both branches, while git rebase rewrites history by moving commits to create a linear sequence. Merge preserves the original timeline, whereas rebase simplifies it by eliminating merge commits.

T (35w, restates=false): Git merge combines two development histories by creating a new commit, preserving the chronological history. Git rebase rewrites history by moving your commits to the tip of another branch, creating a clean, linear branch structure.

## RE18
Question: How do you undo your last commit in git?

B0 (28w, restates=true): To undo the last commit while keeping the changes in your working directory, use `git reset --soft HEAD~1`. To discard the changes completely, use `git reset --hard HEAD~1`.

T (30w, restates=true): You use `git reset --soft HEAD~1` to undo the last commit while keeping your changes staged, or `git reset --hard HEAD~1` to discard both the commit and the changes completely.

## RE02
Question: What is a Docker image?

B0 (30w, restates=true): A Docker image is a lightweight, standalone, and executable package containing everything needed to run an application, including the code, runtime, libraries, and settings, serving as the blueprint for containers.

T (29w, restates=true): A Docker image is a lightweight, standalone, executable package that includes everything needed to run a piece of software, including the code, runtime, libraries, environment variables, and config files.

## RE04
Question: What is a Python decorator?

B0 (22w, restates=true): A Python decorator is a function that takes another function as an argument and extends its functionality without modifying the original code.

T (28w, restates=true): A Python decorator is a function that takes another function as an argument and extends its behavior without modifying the original code, typically applied using the "@" syntax.

## RE05
Question: What is the GIL in Python?

B0 (28w, restates=true): The Global Interpreter Lock is a mutex that protects access to Python objects, preventing multiple threads from executing Python bytecodes at once, which limits concurrency on multi-core processors.

T (25w, restates=true): The GIL is a mutex that prevents multiple threads in CPython from executing Python bytecodes at once, ensuring thread safety but limiting CPU-bound parallel execution.

## RE07
Question: What is a readiness probe in Kubernetes?

B0 (34w, restates=true): A readiness probe in Kubernetes determines when a container is ready to accept traffic. If the probe fails, the endpoint is removed from the service, preventing traffic from reaching the container until it recovers.

T (40w, restates=true): A readiness probe in Kubernetes determines when a container is ready to start accepting traffic. It ensures that the application is fully initialized and can successfully respond to incoming requests before the container is added to the service's load balancer.

