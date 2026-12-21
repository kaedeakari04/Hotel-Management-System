export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.staff) return res.status(401).json({error:{code:'unauthorized',message:'Sign in is required.'}});
    if (!allowedRoles.includes(req.staff.role)) return res.status(403).json({error:{code:'forbidden',message:'You do not have permission for this action.'}});
    next();
  };
}
