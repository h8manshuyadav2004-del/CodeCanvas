import { useEffect } from "react";
import { useRecoilState } from "recoil";
import { Navigate, useParams } from "react-router-dom";
import { userAtom } from "../atoms/userAtom";
import { loadSession } from "../lib/session";

const ProtectedRouter = ({ children }: { children: React.ReactNode }) => {
    const [user, setUser] = useRecoilState(userAtom);
    const params = useParams();

    const saved = user.id && user.roomId ? null : loadSession(params.roomId);

    useEffect(() => {
        if (saved && (!user.id || !user.roomId)) {
            setUser(saved);
        }
    }, [saved, setUser, user.id, user.roomId]);

    if (user.id && user.roomId) {
        return <>{children}</>;
    }

    if (saved) {
        return null;
    }

    return <Navigate to={params.roomId ? `/${params.roomId}` : "/join"} replace />;
};

export default ProtectedRouter;
