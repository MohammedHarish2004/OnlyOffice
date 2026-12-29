@echo off
echo Opening Windows Firewall ports 3000 (Office Drive) and 8080 (ONLYOFFICE)...
netsh advfirewall firewall add rule name="Office Drive Web (TCP 3000)" dir=in action=allow protocol=TCP localport=3000 profile=any
netsh advfirewall firewall add rule name="Office Drive ONLYOFFICE (TCP 8080)" dir=in action=allow protocol=TCP localport=8080 profile=any
echo Done! Employees on the office LAN can now connect.
pause
