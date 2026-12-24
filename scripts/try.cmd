@echo off
rem Starts this copy next to the installed planner, with its own data. The first start copies the progress of the installed one.
set "PLANNER_OLD_DATA=%APPDATA%\skyblock-planner"
start "" "%~dp0SkyBlock Planner.exe" "--user-data-dir=%~dp0data"
